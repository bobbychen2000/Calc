// Aircraft for the three.js renderer. The aircraft objects themselves are js/live/aircraft.js LiveAircraft instances
// (pose, gear/flaps state, lights, livery, LOD distances, model placement, light anchors from the model geometry),
// created and updated by the app exactly as in js/live/app.js. This module only draws them:
//   - imported models (.sfom via js/live/models.js getModel/decodeModel): TSL port of js/shaders/aircraft_real.js
//     ACR_FS: livery colours applied by paint zone on the neutralised texture (fin, engines, fuselage top/belly/
//     stripe), glass (kind 1) as a smooth dark dielectric with a clear-coat reflection layer and warm cabin light at
//     night, bare metal (kind 2), dark (3), light lenses (4); clear-coat on paint (the old shader's hand-made clear
//     coat), gear collapse when retracted (zones 3, 4), selection rim
//   - brand x model livery textures (data/liveries/, chosen by js/aircraft/liveries.js and loaded by LiveAircraft
//     itself: ac.livTex): replace the model's livery atlas (texture 0) and skip the zone recolouring; the atlas alpha
//     (< 0.5) marks cabin windows painted into the atlas (uAtlas in ACR_FS), drawn as glass; neutral skins
//     (ac._livNeutral) keep the zone recolouring; freighter brands (brandIsCargo) get painted-over window plugs
//   - procedural airframes (types without an imported model, and every aircraft beyond the LOD distance): TSL port of
//     js/shaders/aircraft.js AC_FS: livery, passenger windows (2 rows, shades), door outlines, flight-deck panes
//     (sdPoly5 on the unwrapped surface), fin / engine / wing parts; gear, flaps and spoilers as in fleet.js items()
// Per-aircraft values (livery, dims, windows, panes) are per-object uniforms (onObjectUpdate) so every aircraft of a
// model shares one material and one GPU program.
// Review round 2 (26 Sep 2026): the per-aircraft values of imported models come from LiveAircraft.realUniforms() itself
// (they were a hand copy that missed what the aircraft/livery workflows added: freighter / business-jet window plugs
// uNoCabin from freighter() || T.uniform, the registration); the registration is painted on the aft fuselage from a shared
// atlas (RegAtlas, bounded GPU memory); the procedural wing-tip devices (A320neo sharklets, 737 MAX split tips) that
// LiveAircraft.items() adds to the span-reduced models are drawn; while a type's livery texture is pending the
// procedural airframe is drawn (LiveAircraft.liveryPending, as live.html); brand livery textures are evicted
// least-recently-used beyond the tier's budget and re-fetched when needed again (LiveryCache).
import { SPIN } from '../anim/spin.js';
import { THREE, TSL } from './lib.js';
import { m4 } from '../math.js';
import { linearLivery, rotAxisAbout, gearPartMatrix, gearPartShown } from '../aircraft/fleet.js';
import { GearPose } from './gearpose.js';
import { brandIsCargo, liveryFrame, regPlace, fleetNumber } from '../aircraft/liveries.js';
import { tipDeviceData, TIP_WING } from '../aircraft/model.js';
import { HL_ROW, HL_STEPS } from '../aircraft/highlift.js';
import { geometryOf, geometryFromData, textureOf } from './convert.js';
import { hash12, hash13, facingNormalView, lampK } from './tsl/common.js';
import { groundBounce } from './tsl/ground_bounce.js';   // local ground albedo for the light from below (env-10)
import { FlightDecks } from './deck.js';                 // clear flight-deck glass and the inside, near the camera
const { Fn, uniform, attribute, vec2, vec3, vec4, float, texture, dot, abs, max, min, mix, smoothstep, step, clamp, normalize, length, floor, fract, mod, select, If, Discard, fwidth, positionWorld, cameraPosition, normalWorld, pow, sign, sqrt, atan, Loop } = TSL;

const V3 = () => new THREE.Vector3(), V4 = () => new THREE.Vector4();
// per-object uniform: value read from object.userData.acU[key] every time the object is drawn
const gearPose = new GearPose();   // matrices of the moving gear parts, one row per aircraft
const ou = (key, init) => uniform(init).onObjectUpdate(({ object }) => { const U = object.userData.acU; return U ? U[key] : init; });

// Paint seen at a grazing angle (chase view of a fin, 2-6 deg off its plane; docs/research/environment_impl.md §9). A perfect clear
// coat becomes a mirror there (Schlick 0.36 at n.v = 0.2, 0.61 at 0.1), and a dark blue fin took the colour of the horizon sky
// ahead of it. The top coat of an airliner in service is weathered (micro-scratches, orange peel, dirt film): at grazing angles most
// of its reflection is spread into a wide, dim haze instead of an image of the horizon. The mirror part is therefore limited to
// PAINT_F_MAX (I: a look value, not a measurement; the 0.04 at normal incidence is unchanged, the limit acts beyond ~65 deg from
// the normal), the rest of the light reaches the pigment. Cabin glass and flight-deck windows (glass = 1) keep the full Fresnel
// curve. The pigment under the coat has no second air interface (index-matched binder): its own dielectric highlight (the
// material's base lobe) is off where the coat is on (`base`).
export const PAINT_F_MAX = 0.10;
const topCoat = (cc, glass) => {
  const nv = clamp(dot(facingNormalView(), TSL.positionViewDirection), 0.0, 1.0);
  const F = pow(float(1.0).sub(nv), 5.0).mul(0.96).add(0.04);
  return { cc: cc.mul(mix(min(float(PAINT_F_MAX).div(F), 1.0), float(1.0), glass)), base: float(1.0).sub(cc.mul(float(1.0).sub(glass))) };
};

// The paint at a pixel. Where the skin is seen at a glancing angle a pixel covers a strip of the texture many times longer than wide, and the driver's own filter for
// that frayed thin lines (the dark line under the rear body of the 787-9, in the section put in at station 38 m, whose part of the texture is stretched 1.8 times
// lengthwise; the software driver that draws the films). There: eight samples along the long axis of the true footprint, at the mip level of its short axis.
const STRIP_N = 8, TEXELS = 4096;
function paintTexel(tex) {
  const u = TSL.uv(), a = TSL.dFdx(u).mul(TEXELS).toVar(), b = TSL.dFdy(u).mul(TEXELS).toVar(), out = texture(tex, u).toVar();
  const t = TSL.atan(dot(a, b).mul(2.0), dot(a, a).sub(dot(b, b)).add(1e-6)).mul(0.5).toVar(), c = TSL.cos(t).toVar(), s = TSL.sin(t).toVar();
  const long = a.mul(c).add(b.mul(s)).toVar(), l = TSL.length(long).toVar(), w = TSL.length(b.mul(c).sub(a.mul(s))).toVar();
  If(l.greaterThan(2.0).and(l.greaterThan(w.mul(2.0))), () => {
    const size = Math.max(1, (tex.image && tex.image.width) || TEXELS) / TEXELS, lod = TSL.log2(max(max(w, l.div(STRIP_N)).mul(size), 1.0)).toVar(); let o = vec4(0);
    for (let i = 0; i < STRIP_N; i++) o = o.add(texture(tex, u.add(long.mul(((i + 0.5) / STRIP_N - 0.5) / TEXELS))).level(lod));
    out.assign(o.div(STRIP_N));
  });
  return out;
}

// ---------------------------------------------------------------- imported models (ACR_FS)
function realMaterial(tex, liveryTex, atlas = false, wheels = false, fans = false, flapRig = null) {
  const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, clearcoat: 1 });
  const uTop = ou('top', V3()), uBelly = ou('belly', V3()), uTail = ou('tail', V3()), uEng = ou('eng', V3()), uStripe = ou('stripe', V4());
  const uBellyLine = ou('bellyLine', 0), uDirt = ou('dirt', 0.3), uFus = ou('fus', V4()), uFusB = ou('fusB', V4()), uLights = ou('lights', 0), uGearUp = ou('gearUp', 0), uSel = ou('sel', 0), uNoCabin = ou('noCabin', 0);
  const uRegOn = ou('regOn', 0), uReg = ou('reg', V4()), uReg2 = ou('reg2', V4()), uRegRect = ou('regRect', V4());
  const col = attribute('color', 'vec4'), ext = attribute('extra', 'vec4'), LP = attribute('position', 'vec3'), LN = attribute('normal', 'vec3');
  const zone = floor(ext.x.add(0.5));
  // landing gear and its doors: every connected piece belongs to one moving part, "bone" (js/aircraft/gearrig.js: its number in
  // the fraction of extra.x, beside the role in steps of 0.05), whose 3 x 4 matrix is read from this aircraft's row of gearPose
  // (js/three/gearpose.js; row 0 = as built). Once the gear is up the legs collapse away, static parts (4) and belly doors (7, 8) stay
  const uGearRow = ou('gearRow', 0);
  const leg = floor(ext.x.sub(zone).mul(20.0).add(0.5));
  const gearZ = zone.equal(3).or(zone.equal(4));
  m.positionNode = Fn((builder) => {
    const p = LP.toVar(), n = LN.toVar();
    if (wheels) {   // (?wheelspin=1 only: js/anim/wheelspin.js; wheel = axle x, y, tyre radius)
      const WH = attribute('wheel', 'vec3'), uS = ou('wheelS', 0);
      If(WH.z.greaterThan(0.01), () => {
        const a = uS.div(WH.z).negate(), c = TSL.cos(a), s = TSL.sin(a); const dx = p.x.sub(WH.x), dy = p.y.sub(WH.y);
        p.x.assign(c.mul(dx).sub(s.mul(dy)).add(WH.x)); p.y.assign(s.mul(dx).add(c.mul(dy)).add(WH.y));
        const nx = n.x, ny = n.y; n.assign(vec3(c.mul(nx).sub(s.mul(ny)), s.mul(nx).add(c.mul(ny)), n.z));
      });
    }
    if (fans) {   // (?fanspin=1 only: js/anim/wheelspin.js; fan = axis y, z, 1 port / 2 starboard, + 2 = anti-clockwise seen from behind; revolutions)
      const FN = attribute('fan', 'vec3'), uP = ou('fanP', 0), uS = ou('fanS', 0);
      If(FN.z.greaterThan(0.5), () => {
        const a = select(mod(FN.z.add(0.5), 2.0).lessThan(1.0), uS, uP).mul(select(FN.z.greaterThan(2.5), float(-6.2831853), float(6.2831853))), c = TSL.cos(a), s = TSL.sin(a); const dy = p.y.sub(FN.x), dz = p.z.sub(FN.y);
        p.y.assign(c.mul(dy).sub(s.mul(dz)).add(FN.x)); p.z.assign(s.mul(dy).add(c.mul(dz)).add(FN.y));
        const ny = n.y, nz = n.z; n.assign(vec3(n.x, c.mul(ny).sub(s.mul(nz)), s.mul(ny).add(c.mul(nz))));
      });
    }
    If(gearZ.and(uGearRow.greaterThan(0.5)), () => {
      const c = TSL.int(mod(floor(ext.x.sub(zone).mul(2000.0).add(0.5)), 100.0)).mul(3).toVar(), r = TSL.int(uGearRow.add(0.5));
      const row = (k) => TSL.textureLoad(gearPose.tex, TSL.ivec2(c.add(k), r)).toVar(), A = row(0), B = row(1), C = row(2), q = vec4(p, 1.0).toVar(), d = vec4(n, 0.0).toVar();
      p.assign(vec3(dot(A, q), dot(B, q), dot(C, q))); n.assign(vec3(dot(A, d), dot(B, d), dot(C, d)));
    });
    // flaps, slats, spoilers (js/aircraft/highlift.js: surface number in the fraction of extra.x, table of HL_ROW vec4 per
    // surface: hinge point + spoiler angle, axis, then angle and shift at each of 17 settings; hlMove is the same arithmetic)
    if (flapRig) {
      const F = ext.x.sub(zone), sid = mod(floor(F.mul(2000.0).add(0.5)), 100.0), uF = ou('flaps', 0), uS = ou('spoil', 0);
      const HL = TSL.uniformArray(Array.from({ length: flapRig.n * HL_ROW }, (_, i) => new THREE.Vector4().fromArray(flapRig.data, i * 4)), 'vec4');
      If(gearZ.not().and(F.greaterThan(0.02)).and(sid.greaterThan(0.5)).and(uF.greaterThan(0.0005).or(uS.greaterThan(0.0005))), () => {
        const o = TSL.int(sid).sub(1).mul(HL_ROW).toVar(), f = clamp(uF, 0.0, 1.0).mul(HL_STEPS), k = min(floor(f), HL_STEPS - 1);
        const H = HL.element(o), A = HL.element(o.add(1)).xyz, r = o.add(TSL.int(k)).toVar(); const q = mix(HL.element(r.add(2)), HL.element(r.add(3)), f.sub(k)).toVar();
        const a = q.x.add(H.w.mul(uS)), c = TSL.cos(a), s = TSL.sin(a); const turn = (v) => v.mul(c).add(TSL.cross(A, v).mul(s)).add(A.mul(dot(A, v).mul(float(1.0).sub(c))));
        const d = p.sub(H.xyz).toVar(); p.assign(turn(d).add(H.xyz).add(vec3(q.y, q.z, 0.0))); const m0 = n.toVar(); n.assign(turn(m0));
      });
    }
    If(uGearUp.greaterThan(0.5).and(gearZ).and(leg.notEqual(4)).and(leg.notEqual(7)).and(leg.notEqual(8)), () => { p.assign(vec3(0)); });
    TSL.normalLocal.assign(n);
    // motion vectors: the deformation counts as static (else every gear pixel reports its whole swing offset as velocity
    // and TRAA smears it: verifier 13 Nov; the pattern of three's Line2NodeMaterial)
    if (builder && builder.needsPreviousData && builder.needsPreviousData()) TSL.positionPrevious.assign(p);
    return p;
  })();
  let R = null;
  const core = () => {
    const kc = ext.y; const alphaTest = kc.greaterThan(7.5); const kind = floor(mod(kc, 8.0).add(0.5)).toVar();
    const tx = tex ? (liveryTex ? paintTexel(tex) : texture(tex, TSL.uv())) : vec4(1); if (tex) If(alphaTest.and(tx.a.lessThan(0.5)), () => { Discard(); });
    const mcol = col.rgb, texWhite = col.a;
    const albedo = mcol.mul(tx.rgb).toVar(); const rough = ext.z.toVar(), metal = ext.w.toVar(); const emis = vec3(0).toVar(); const cc = float(0).toVar(); const ccr = float(0.09).toVar(); const gl = float(0).toVar();
    // freighter (ACR_FS uNoCabin): cabin glass aft of the flight deck is a painted-over window plug in the top colour
    const plug = kind.equal(1).and(uNoCabin.greaterThan(0.5)).and(LP.x.lessThan(uFusB.z.negate()));
    If(plug, () => { albedo.assign(uTop); rough.assign(0.4); cc.assign(1.0); })
    .ElseIf(kind.equal(1), () => { // glass: dark, smooth reflective layer; warm cabin light behind passenger windows at night
      albedo.assign(vec3(0.012, 0.013, 0.015)); rough.assign(0.4); cc.assign(1.0); ccr.assign(0.02); gl.assign(1.0);
      const cockpit = LP.x.greaterThan(uFusB.z.negate());
      const h = hash12(floor(vec2(LP.x.mul(2.0), sign(LP.z))).add(13.0));
      emis.assign(select(cockpit, vec3(0.02, 0.03, 0.05), vec3(1.0, 0.78, 0.5).mul(h.mul(0.45).add(0.55)).mul(step(0.08, h))).mul(uFusB.w));
    }).ElseIf(kind.equal(0), () => {
      if (liveryTex) { albedo.assign(tx.rgb); cc.assign(1.0); }
      else {
        const lumL = dot(tx.rgb, vec3(0.2126, 0.7152, 0.0722));
        const sh = tex ? clamp(lumL.div(pow(max(texWhite, 0.2), 2.2)), 0.0, 1.1) : float(1.0);
        const whiteish = sh.greaterThan(0.5).and(dot(mcol, vec3(0.333)).greaterThan(0.4));
        const shT = mix(float(1.0), sh, 0.5);
        const finPx = LP.y.greaterThan(uFusB.x.add(0.06)).and(abs(LP.z).lessThan(1.2)).and(LP.x.lessThan(uFus.z.mul(0.5)));
        const e = length(vec2(LP.y.div(uFus.x.mul(1.12)), LP.z.div(uFus.y.mul(1.12))));
        const px = fwidth(LP.y).add(1e-3);
        const belly = float(1.0).sub(smoothstep(uBellyLine.sub(px), uBellyLine.add(px), LP.y));
        const c = mix(uTop, uBelly, belly).toVar();
        const sy = uBellyLine.add(uFus.x.mul(0.25));
        c.assign(mix(c, uStripe.rgb, smoothstep(sy.sub(0.09).sub(px), sy.sub(0.09).add(px), LP.y).sub(smoothstep(sy.add(0.09).sub(px), sy.add(0.09).add(px), LP.y)).mul(step(0.5, uStripe.w))));
        If(finPx.and(whiteish).and(zone.notEqual(2)).and(zone.notEqual(7)), () => { albedo.assign(uTail.mul(shT)); })
          .ElseIf(zone.equal(2).and(whiteish), () => { albedo.assign(uEng.mul(shT)); })
          // (body colours inside the body's ellipse; never on a flap, slat or spoiler: a fraction in extra.x)
          .ElseIf(zone.equal(0).and(whiteish), () => { albedo.assign(select(e.lessThan(1.0).and(LP.x.greaterThan(uFus.z.add(0.5))).and(ext.x.sub(zone).lessThan(0.02)), c.mul(sh), vec3(0.9).mul(sh))); })
          .ElseIf(whiteish, () => { albedo.assign(vec3(0.9).mul(sh)); });
        cc.assign(1.0);
      }
      albedo.mulAssign(float(1.0).sub(uDirt.mul(0.18).mul(smoothstep(-0.3, -0.9, LP.y.div(max(uFus.x, 0.5))))));
    }).ElseIf(kind.equal(2), () => { rough.assign(0.28); metal.assign(0.9); albedo.assign(max(albedo, vec3(0.55))); })
      .ElseIf(kind.equal(3), () => { rough.assign(0.7); })
      .ElseIf(kind.equal(4), () => { emis.assign(albedo.mul(uFusB.w.mul(40.0).add(0.6)).mul(uLights)); });
    // painted cabin windows of the livery atlas (ACR_FS winA): smooth glass over a dark cabin, warm light at night;
    // freighters and business jets on an airliner model (uNoCabin): the window texels are painted over in the top colour
    let winA = float(0.0);
    if (atlas && tex) {
      const winA0 = select(kind.equal(0), float(1.0).sub(smoothstep(0.35, 0.6, tx.a)), float(0.0));
      winA = winA0.mul(float(1.0).sub(uNoCabin));
      albedo.assign(mix(albedo, uTop, winA0.mul(uNoCabin)));
      const h = hash12(floor(vec2(LP.x.mul(2.0), sign(LP.z))).add(13.0));
      albedo.assign(mix(albedo, vec3(0.012, 0.013, 0.015), winA)); rough.assign(mix(rough, 0.4, winA)); ccr.assign(mix(ccr, 0.02, winA)); gl.assign(max(gl, winA));
      emis.addAssign(vec3(1.0, 0.78, 0.5).mul(h.mul(0.45).add(0.55)).mul(step(0.08, h)).mul(uFusB.w).mul(winA));
    }
    // registration (ACR_FS uReg*): uReg = (station from the nose, width, centre height, row height) in model units; the
    // atlas slot uRegRect = (u0, v0, du, dv) holds the port-side row over the starboard row. Black texels are the letters,
    // inked dark or white by the paint under them; coloured texels are the flag. Only on the fuselage sides (|LN.z| >
    // 0.45) of paint (kind 0, zone 0), not on window glass.
    {
      const stb = LP.z.greaterThan(0.0);
      // uReg2: the same four values of the airline's own number (width 0 = none), drawn in the last FLEET_W rows of the slot (its width follows from its height, uRegRect.w)
      const st = LP.x.negate(); const in2 = step(uReg2.x, st).mul(step(st, uReg2.x.add(uReg2.y))).mul(step(abs(LP.y.sub(uReg2.z)), uReg2.w.mul(0.5))).mul(step(1e-4, uReg2.y));
      const rr = mix(uReg, uReg2, in2);
      const u0 = st.sub(rr.x).div(max(rr.y, 1e-4)); const u = select(stb, float(1.0).sub(u0), u0);
      const v = rr.z.add(rr.w.mul(0.5)).sub(LP.y).div(max(rr.w, 1e-4));
      const inR = step(0.0, u).mul(step(u, 1.0)).mul(step(0.0, v)).mul(step(v, 1.0));
      const uc = clamp(u, 0.0, 1.0); const ruv = vec2(uRegRect.x.add(mix(uc.mul(uRegRect.z), uc.sub(1.0).mul(FLEET_W * REG_ROW / REG_W).add(1.0).mul(uRegRect.w.mul(REG_W * regAtlas.H / (REG_H * regAtlas.W))), in2)), uRegRect.y.add(clamp(v, 0.0, 1.0).add(select(stb, float(1.0), float(0.0))).mul(0.5).mul(uRegRect.w)));
      const r = texture(regAtlas.tex, ruv);
      const on = inR.mul(uRegOn).mul(select(kind.equal(0).and(zone.equal(0)), float(1.0), float(0.0))).mul(step(winA, 0.5)).mul(step(0.45, abs(LN.z))).mul(step(0.004, r.a));
      const ink = step(max(r.r, max(r.g, r.b)), 0.03);
      const inkC = select(dot(albedo, vec3(0.2126, 0.7152, 0.0722)).greaterThan(0.22), vec3(0.025, 0.027, 0.032), vec3(0.86, 0.87, 0.88));
      albedo.assign(mix(albedo, mix(r.rgb, inkC, ink), r.a.mul(on)));
    }
    // selection rim (ACR_FS uSel)
    const V = normalize(cameraPosition.sub(positionWorld)); const N = normalize(normalWorld);
    emis.addAssign(vec3(1.0, 0.72, 0.2).mul(uSel).mul(0.35).mul(pow(float(1.0).sub(max(dot(N, V), 0.0)), 3.0)));
    const ao = mix(float(0.72), float(1.0), smoothstep(-0.7, 0.3, N.y));
    const coat = topCoat(cc, gl);
    return { albedo, rough, metal, emis, cc: coat.cc, ccr, ao, base: coat.base };
  };
  const A = Fn(() => { R = core(); return vec4(R.albedo, R.rough); }).once();
  const B = Fn(() => { A(); return vec4(R.emis, R.metal); }).once();
  const C = Fn(() => { A(); return vec4(R.cc, R.ccr, R.ao, R.base); }).once();
  const GBn = Fn(() => { A(); return groundBounce(R.albedo, R.metal, R.ao, normalize(normalWorld)); }).once();   // env-10 (tsl/ground_bounce.js)
  m.colorNode = vec4(A().xyz, 1.0); m.roughnessNode = A().w; m.metalnessNode = B().w; m.emissiveNode = B().xyz.mul(lampK).add(GBn()); // lamp units (tsl/common.js lampK) + local ground bounce
  m.clearcoatNode = C().x; m.clearcoatRoughnessNode = C().y; m.aoNode = C().z; m.specularIntensityNode = C().w;
  m.normalNode = facingNormalView(); m.clearcoatNormalNode = facingNormalView();
  return m;
}

// ---------------------------------------------------------------- procedural airframes (AC_FS)
const sdBox = (p, c, hs, r) => { const d = abs(p.sub(c)).sub(hs).add(r); return length(max(d, 0.0)).add(min(max(d.x, d.y), 0.0)).sub(r); };
// signed distance to a 5-gon (AC_FS sdPoly5)
const sdPoly5 = Fn(([p, v0, v1, v2, v3, v4]) => {
  const V = [v0, v1, v2, v3, v4];
  const d = dot(p.sub(v0), p.sub(v0)).toVar(); const s = float(1.0).toVar();
  for (let i = 0, j = 4; i < 5; j = i, i++) {
    const e = V[j].sub(V[i]), w = p.sub(V[i]); const ee = dot(e, e);
    If(ee.greaterThan(1e-10), () => {
      const b = w.sub(e.mul(clamp(dot(w, e).div(ee), 0.0, 1.0)));
      d.assign(min(d, dot(b, b)));
      const c1 = p.y.greaterThanEqual(V[i].y), c2 = p.y.lessThan(V[j].y), c3 = e.x.mul(w.y).greaterThan(e.y.mul(w.x));
      If(c1.and(c2).and(c3).or(c1.not().and(c2.not()).and(c3.not())), () => { s.mulAssign(-1.0); });
    });
  }
  return s.mul(sqrt(d));
}).setLayout({ name: 'sdPoly5', type: 'float', inputs: [{ name: 'p', type: 'vec2' }, { name: 'v0', type: 'vec2' }, { name: 'v1', type: 'vec2' }, { name: 'v2', type: 'vec2' }, { name: 'v3', type: 'vec2' }, { name: 'v4', type: 'vec2' }] });

function procMaterial(noiseTex, detailed) {
  const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, clearcoat: 1 });
  const uTop = ou('top', V3()), uBelly = ou('belly', V3()), uTail = ou('tail', V3()), uTail2 = ou('tail2', V3()), uEng = ou('eng', V3()), uStripe = ou('stripe', V4());
  const uBellyLine = ou('bellyLine', 0), uTailStyle = ou('tailStyle', 1), uDirt = ou('dirt', 0.3), uDims = ou('dims', V4()), uWin = ou('win', V4()), uWinSize = ou('winSize', new THREE.Vector2()), uWin2 = ou('win2', V4()), uWinSize2 = ou('winSize2', new THREE.Vector2());
  const uDoorsA = ou('doorsA', V4()), uDoorB = ou('doorB', -100), uPaneInfo = ou('paneInfo', V4()), uSeed = ou('seed', 0.5);
  const uQ = []; for (let i = 0; i < 9; i++) uQ.push(ou('q' + i, V4()));
  const col = attribute('color', 'vec4'), ext = attribute('extra', 'vec4'), LP = attribute('position', 'vec3'), vUV = TSL.uv();
  let R = null;
  const core = () => {
    const part = floor(ext.z.add(0.5)).toVar(); const albedo = col.rgb.toVar(); const rough = ext.x.toVar(), metal = ext.y.toVar(); const cc = float(0).toVar(); const glass = float(0).toVar();
    const L = uDims.x, Rr = uDims.y; const px = max(fwidth(vUV.x), fwidth(vUV.y)).add(1e-4).toVar();
    If(part.equal(1), () => {
      const xn = vUV.x, yr = vUV.y, zz = abs(LP.z);
      albedo.assign(mix(uBelly, uTop, smoothstep(uBellyLine.sub(px), uBellyLine.add(px), yr)));
      const sy = uWin.w.sub(0.55);
      albedo.assign(mix(albedo, uStripe.rgb, smoothstep(sy.sub(0.18).sub(px), sy.sub(0.18).add(px), yr).sub(smoothstep(sy.add(0.02).sub(px), sy.add(0.02).add(px), yr)).mul(step(uWin.x.sub(2.0), xn)).mul(step(0.5, uStripe.w))));
      const tw = xn.add(yr.mul(1.4)).sub(L.sub(Rr.mul(4.6)));
      albedo.assign(mix(albedo, uTail, smoothstep(px.mul(-2.0), px.mul(2.0), tw).mul(smoothstep(Rr.mul(0.05).sub(px), Rr.mul(0.05).add(px), yr)).mul(uTailStyle)));
      cc.assign(1.0);
      if (detailed) {
        const onSide = smoothstep(Rr.mul(0.5), Rr.mul(0.75), zz);
        const doors = [uDoorsA.x, uDoorsA.y, uDoorsA.z, uDoorsA.w, uDoorB];
        for (let row = 0; row < 2; row++) {
          const Wn = row === 0 ? uWin : uWin2, Ws = row === 0 ? uWinSize : uWinSize2;
          const cell = xn.sub(Wn.x).div(Wn.z); const ci = floor(cell.add(0.5)); const cx = cell.sub(ci).mul(Wn.z);
          const valid = Wn.y.greaterThan(Wn.x).and(ci.greaterThanEqual(0.0)).and(ci.lessThanEqual(floor(Wn.y.sub(Wn.x).div(Wn.z).add(0.5)))).and(onSide.greaterThan(0.0));
          const d = sdBox(vec2(cx, yr), vec2(0.0, Wn.w), Ws.mul(0.5), min(Ws.x, Ws.y).mul(0.46));
          let inDoor = float(0);
          for (const dx of doors) inDoor = max(inDoor, float(1.0).sub(step(0.95, abs(Wn.x.add(ci.mul(Wn.z)).sub(dx)))));
          const aa = max(fwidth(d), 1e-4);
          const w = float(1.0).sub(smoothstep(aa.negate(), aa, d)).mul(float(1.0).sub(inDoor)).mul(onSide).mul(select(valid, float(1.0), float(0.0)));
          const ring = float(1.0).sub(smoothstep(float(0.018).sub(aa), float(0.018).add(aa), d)).mul(float(1.0).sub(inDoor)).mul(onSide).mul(select(valid, float(1.0), float(0.0))).sub(w);
          const farF = smoothstep(0.04, 0.2, px);
          albedo.assign(mix(albedo, albedo.mul(0.55), max(ring, 0.0).mul(float(1.0).sub(farF))));
          const hsh = hash13(vec3(ci, float(row).add(sign(LP.z).mul(7.0)), uSeed.mul(113.0)));
          const shadeTop = select(hsh.lessThan(0.22), float(1.0), select(hsh.lessThan(0.32), float(0.45), float(0.0)));
          const yIn = yr.sub(Wn.w.sub(Ws.y.mul(0.5))).div(Ws.y);
          const shade = step(float(1.0).sub(shadeTop), yIn).mul(step(0.001, shadeTop));
          const inner = mix(mix(vec3(0.03, 0.03, 0.032).mul(hash13(vec3(ci, 3.0, uSeed)).mul(0.6).add(0.7)), vec3(0.42, 0.42, 0.41), shade), vec3(0.05), farF.mul(0.6));
          albedo.assign(mix(albedo, inner, w)); rough.assign(mix(rough, 0.6, w)); glass.assign(max(glass, w));
        }
        for (const dx of doors) {
          const ddx = xn.sub(dx);
          const d = sdBox(vec2(ddx, yr), vec2(0.0, uWin.w.sub(0.62)), vec2(0.5, 0.95), 0.18);
          const line = float(1.0).sub(smoothstep(0.0, px.mul(1.2).add(0.012), abs(d))).mul(step(abs(ddx), 1.2)).mul(step(Rr.mul(0.5), zz));
          albedo.assign(mix(albedo, albedo.mul(0.45), line.mul(0.8).mul(float(1.0).sub(smoothstep(0.1, 0.3, px)))));
        }
        // flight-deck panes on the unwrapped surface (x from the nose, arc length from the crown)
        const qs = vec2(xn, ext.w);
        const best = float(1e3).toVar();
        for (let k = 0; k < 3; k++) {
          const sd = sdPoly5(qs, uQ[k * 3].xy, uQ[k * 3].zw, uQ[k * 3 + 1].xy, uQ[k * 3 + 1].zw, uQ[k * 3 + 2].xy).sub(uPaneInfo.x);
          best.assign(select(float(k).lessThan(uPaneInfo.y), min(best, sd), best));
        }
        const inCock = step(uPaneInfo.w, LP.x);
        const aa = max(fwidth(best), 1e-4).mul(0.8); const farF = smoothstep(0.03, 0.12, px);
        const mk = float(1.0).sub(smoothstep(uPaneInfo.z.sub(aa), uPaneInfo.z.add(aa), best)).mul(step(1e-6, uPaneInfo.z)).mul(inCock);
        albedo.assign(mix(albedo, vec3(0.018, 0.019, 0.021), mk)); rough.assign(mix(rough, 0.22, mk));
        const seal = float(1.0).sub(smoothstep(float(0.03).sub(aa), float(0.03).add(aa), best)).mul(inCock);
        albedo.assign(mix(albedo, vec3(0.03, 0.031, 0.033), seal)); rough.assign(mix(rough, 0.55, seal));
        const g = float(1.0).sub(smoothstep(aa.negate(), aa, best)).mul(inCock);
        albedo.assign(mix(albedo, vec3(0.022, 0.024, 0.026).mul(clamp(best.negate().div(0.25), 0.0, 1.0).mul(0.4).add(0.8)), g)); rough.assign(mix(rough, 0.5, g)); glass.assign(max(glass, g));
        void farF;
      }
      albedo.mulAssign(mix(float(0.94), float(1.0), smoothstep(0.8, 1.6, vUV.x)));
      albedo.mulAssign(float(1.0).sub(uDirt.mul(0.25).mul(smoothstep(Rr.mul(-0.4), Rr.negate(), vUV.y)).mul(texture(noiseTex, vec2(vUV.x.mul(0.05), vUV.y.mul(0.2))).b.mul(0.4).add(0.6))));
    }).ElseIf(part.equal(3), () => { // fin
      const diag = vUV.y.add(LP.x.negate().mul(0.06));
      albedo.assign(mix(uTail, uTail2, smoothstep(0.54, 0.56, fract(diag.mul(0.9).add(0.2))).mul(step(0.5, uTailStyle)))); rough.assign(0.26); cc.assign(1.0);
    }).ElseIf(part.equal(4), () => { albedo.assign(uEng); rough.assign(0.3); cc.assign(1.0); })
      .ElseIf(part.equal(11), () => { albedo.assign(vec3(0.8, 0.81, 0.83)); rough.assign(0.14); metal.assign(1.0); })
      .ElseIf(part.equal(5), () => { const a = atan(LP.y, LP.z); albedo.assign(vec3(0.1, 0.105, 0.11).mul(step(0.5, fract(a.mul(22.0 / 6.2831))).mul(0.3).add(0.7))); rough.assign(0.35); metal.assign(0.7); })
      .ElseIf(part.equal(2).or(part.equal(8)).or(part.equal(13)), () => {
        const base = select(part.equal(8), mix(vec3(0.72, 0.73, 0.75), uTop, 0.4), vec3(0.66, 0.67, 0.69));
        albedo.assign(base.mul(texture(noiseTex, LP.xz.mul(0.08)).b.mul(0.12).add(0.92)));
        const le = float(1.0).sub(smoothstep(0.035, 0.06, abs(vUV.y.sub(0.5))));
        albedo.assign(mix(albedo, vec3(0.8, 0.81, 0.83), le)); metal.assign(mix(metal, 1.0, le)); rough.assign(mix(rough, 0.2, le));
        const gl = float(1.0).sub(smoothstep(0.0, px.add(0.03), abs(fract(LP.z.div(1.9).add(0.5)).sub(0.5)).mul(1.9)));
        albedo.mulAssign(float(1.0).sub(gl.mul(0.08).mul(float(1.0).sub(smoothstep(0.05, 0.12, px)))));
      }).ElseIf(part.equal(12), () => { albedo.assign(uTop.mul(0.95)); rough.assign(0.35); cc.assign(1.0); });
    const ao = mix(float(0.75), float(1.0), smoothstep(-0.6, 0.4, normalize(normalWorld).y));
    // glass: smooth clear-coat layer over the dark cabin / flight deck
    const coat = topCoat(max(cc.mul(float(1.0).sub(glass)), glass), glass);
    return { albedo, rough: rough, metal, cc: coat.cc, base: coat.base, ccr: mix(float(0.08), float(0.02), glass), ao };
  };
  const A = Fn(() => { R = core(); return vec4(R.albedo, R.rough); }).once();
  const B = Fn(() => { A(); return vec4(R.metal, R.cc, R.ccr, R.ao); }).once();
  m.colorNode = vec4(A().xyz, 1.0); m.roughnessNode = A().w; m.metalnessNode = B().x; m.clearcoatNode = B().y; m.clearcoatRoughnessNode = B().z; m.aoNode = B().w; m.specularIntensityNode = Fn(() => { A(); return R.base; }).once()();
  m.emissiveNode = Fn(() => { A(); return groundBounce(R.albedo, R.metal, R.ao, normalize(normalWorld)); }).once()();   // local ground bounce (env-10)
  m.normalNode = facingNormalView(); m.clearcoatNormalNode = facingNormalView();
  return m;
}

// ---------------------------------------------------------------- per-aircraft uniform values
function liveryU(ac, U) {
  const C = linearLivery(ac.liv); const set = (k, a) => { if (!U[k]) U[k] = a.length === 4 ? new THREE.Vector4() : new THREE.Vector3(); U[k].fromArray(a); };
  set('top', C.top); set('belly', C.belly); set('tail', C.tail); set('tail2', C.tail2); set('eng', C.eng); set('stripe', C.stripe);
  U.tailStyle = ac.liv.tailStyle; U.dirt = ac.dirt; U.sel = ac.selected || 0;
}
// imported models: LiveAircraft.realUniforms(LU) (the old renderer's per-frame call, js/live/aircraft.js) mapped onto the
// per-object uniforms; its registration texture is not used (ac.uNoReg: the decal comes from RegAtlas, see there)
function realU(ac, U, LU) {
  if (typeof ac.realUniforms !== 'function') return realUFallback(ac, U);
  ac.uNoReg = true; ac.realUniforms(LU);
  const v3 = (k, a) => { (U[k] = U[k] || new THREE.Vector3()).set(a[0], a[1], a[2]); }, v4 = (k, a) => { (U[k] = U[k] || new THREE.Vector4()).set(a[0], a[1], a[2], a[3] ?? 0); };
  v3('top', LU.uLivTop); v3('belly', LU.uLivBelly); v3('tail', LU.uLivTail); v3('tail2', LU.uLivTail2); v3('eng', LU.uLivEngine); v4('stripe', LU.uLivStripe);
  U.bellyLine = LU.uBellyLine; U.tailStyle = LU.uTailStyle; U.dirt = LU.uDirt; U.noCabin = LU.uNoCabin ? 1 : 0;
  v4('fus', LU.uFus); v4('fusB', LU.uFusB); U.lights = LU.uLights; U.gearUp = LU.uGearUp; U.sel = LU.uSel || 0;
  U.flaps = LU.uFlaps || 0; U.spoil = LU.uSpoil || 0; U.gearRow = gearPose.put(LU.gearPal);
}
// (an older LiveAircraft without realUniforms: the round-1 copy)
function realUFallback(ac, U) {
  liveryU(ac, U);
  const L = ac.liv, T = ac.T, d = ac.model.dims; const s = T.L / d.L;
  U.bellyLine = (L.bellyLine * T.R / 1.98) / s;
  (U.fus = U.fus || new THREE.Vector4()).set(d.R, d.Rz, d.tailX, d.L);
  const cockX = Math.max(2.5, (T.win && T.win[0] ? T.win[0].x0 - 0.45 : 0.12 * T.L)) / s;
  (U.fusB = U.fusB || new THREE.Vector4()).set(d.crown, d.belly, cockX, ac.cabin || 0);
  U.lights = (ac.lightsOn.landing || ac.lightsOn.taxi) ? 1 : 0; U.gearUp = ac.gear <= 0.001 ? 1 : 0;
  U.noCabin = (L && brandIsCargo(L.brand)) || (ac.freighter && ac.freighter()) || (ac.T && ac.T.uniform) ? 1 : 0;
}

// ---------------------------------------------------------------- registration atlas
// The registration decal of js/shaders/aircraft_real.js (uReg*), drawn into one shared canvas atlas instead of a texture
// per aircraft (js/live/models.js registrationTexture keeps every registration ever drawn for the session: GPU memory that
// grows with the traffic, review round 2 memory finding). Layout and placement replicate
// js/live/models.js registrationTexture (lines ~281-325 on 26 Sep 2026: ROW, CAP, drawFlag, port row over starboard row,
// flag aft of the text unless flag_first) and js/live/aircraft.js regUniforms (lines ~102-113: CAP_FRAC, h = P.h x F.H /
// CAP_FRAC, station P.sn x F.L, height F.winY + P.dy x F.H); requested as exports in docs/requests/engine_exports.md §7.
// Who gets a slot (22 Dec 2026): the aircraft whose letters are tallest on the screen, the selected one before all others. Until
// then the slots went to whoever asked first within 350 m, whatever the lens: through a long lens 50-80 aircraft asked for 32 slots
// and the subject of the shot flew without its registration, or it lost it beyond 350 m although its letters were 15 pixels tall.
// An aircraft asks when its letters are REG_PX tall or it is within REG_DIST; one outside the picture asks last. A holder keeps its
// slot until another's letters are REG_HOLD times as tall, so slots do not change hands from frame to frame. The first
// `big` slots have twice the resolution, for the aircraft nearest to the camera (letters over 47 pixels tall).
const REG_ROW = 64, REG_CAP = 0.74, REG_W = 512, REG_H = 2 * REG_ROW, REG_DIST = 350, REG_PX = 1.5, REG_HOLD = 1.5, REG_BIG_PX = REG_ROW * REG_CAP, FLEET_W = 1.5, FLEET_CAP = 0.5;
function drawFlag(ctx, kind, x, y, h, mirror) { // js/live/models.js drawFlag (replica)
  const w = h * (kind === 'MX' ? 7 / 4 : 19 / 10);
  ctx.save(); ctx.translate(x + (mirror ? w : 0), y); ctx.scale(mirror ? -1 : 1, 1);
  if (kind === 'US') {
    for (let i = 0; i < 13; i++) { ctx.fillStyle = i % 2 ? '#FFFFFF' : '#B22234'; ctx.fillRect(0, i * h / 13, w, h / 13 + 0.5); }
    ctx.fillStyle = '#3C3B6E'; ctx.fillRect(0, 0, w * 0.4, h * 7 / 13);
    ctx.fillStyle = '#FFFFFF'; for (let r = 0; r < 5; r++) for (let c = 0; c < 6; c++) { ctx.beginPath(); ctx.arc(w * 0.4 * (c + 0.5) / 6, h * 7 / 13 * (r + 0.5) / 5, h * 0.022, 0, 7); ctx.fill(); }
  } else if (kind === 'MX') {
    const cs = ['#006847', '#FFFFFF', '#CE1126']; cs.forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(i * w / 3, 0, w / 3 + 0.5, h); });
    ctx.fillStyle = '#8C5A2B'; ctx.beginPath(); ctx.arc(w / 2, h / 2, h * 0.14, 0, 7); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(120,120,120,0.8)'; ctx.lineWidth = 1; ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
  ctx.restore(); return w;
}
export class RegAtlas {
  // big: number of slots of twice the size (2 per 256 px row); rows: height in rows of ordinary slots
  constructor(cols = 4, rows = 8, big = 0) {
    this.cols = cols; this.rows = rows; this.slots = []; this.byKey = new Map();
    const W = this.W = cols * REG_W, H = this.H = rows * REG_H, per = cols / 2, top = Math.ceil(big / per) * 2;
    const cv = typeof document !== 'undefined' ? Object.assign(document.createElement('canvas'), { width: W, height: H }) : null; this.cv = cv; this.ctx = cv && cv.getContext('2d');
    this.tex = cv ? new THREE.CanvasTexture(cv) : new THREE.DataTexture(new Uint8Array(4), 1, 1);
    Object.assign(this.tex, { flipY: false, colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 8, premultiplyAlpha: false });
    const slot = (x, y, k) => this.slots.push({ i: this.slots.length, x, y, k, key: null, score: 0, w: 0, aspect: 1, ready: false });
    for (let i = 0; i < big; i++) slot((i % per) * 2 * REG_W, Math.floor(i / per) * 2 * REG_H, 2);
    for (let r = top; r < rows; r++) for (let c = 0; c < cols; c++) slot(c * REG_W, r * REG_H, 1);
    this.dirty = false; this.tUp = -1e9;
  }
  // wants: [{ key, reg, flag, flagFirst, ink, no, style, px }] of this frame (px: height of the letters on the screen, also the rank)
  assign(wants) {
    if (!this.ctx) return;
    const W = new Map(); for (const w of wants) { const q = W.get(w.key); if (!q || q.px < w.px) W.set(w.key, w); }
    for (const s of this.slots) { const w = s.key !== null && W.get(s.key); s.score = w ? w.px : 0; }
    const list = [...W.values()].sort((a, b) => b.px - a.px || (a.key < b.key ? -1 : 1));
    // the weakest slot of a kind for a newcomer of rank px: an empty one, one nobody asks for, or a holder it beats by REG_HOLD
    const take = (k, px) => { let m = null; for (const s of this.slots) if (s.k === k && (!m || (s.key === null ? -1 : s.score) < (m.key === null ? -1 : m.score))) m = s; return m && (m.key === null || m.score * REG_HOLD < px) ? m : null; };
    const put = (s, w) => {
      if (s.key !== null && this.byKey.get(s.key) === s) this.byKey.delete(s.key);
      s.key = w.key; s.score = w.px; s.aspect = this.draw(s, w.reg, w.flag, w.flagFirst, w.ink || '#000000', w.no, w.style || 'bold'); s.ready = false; this.dirty = true; return s;
    };
    for (const w of list) {
      const h = this.byKey.get(w.key);
      if (w.px > REG_BIG_PX && !(h && h.k === 2)) {
        // the twin in a big slot shows as soon as it is on the GPU; the small one is free from then on
        let b = this.slots.find(s => s.k === 2 && s.key === w.key); if (!b) { b = take(2, w.px); if (b) put(b, w); }
        if (b) { if (!h) this.byKey.set(w.key, b); else b.score = w.px; continue; }
      }
      if (h) continue; const s = take(1, w.px); if (s) this.byKey.set(w.key, put(s, w));
    }
  }
  // -> { rect: [u0, v0, du, dv], aspect } or null (no slot, or its picture is not on the GPU yet)
  get(key) {
    const s = this.byKey.get(key); if (!s || !s.ready) return null;
    return { rect: [s.x / this.W, s.y / this.H, s.w / this.W, REG_H * s.k / this.H], aspect: s.aspect };
  }
  draw(s, reg, flag, flagFirst, ink, fleet, style) {
    const ctx = this.ctx, x0 = s.x, y0 = s.y, ROW = REG_ROW * s.k, CW = REG_W * s.k, CH = REG_H * s.k, WM = CW - 4 - (fleet ? FLEET_W * ROW : 0);   // (the fleet number's field at the right end of the slot: js/live/models.js)
    ctx.clearRect(x0, y0, CW, CH);
    let px = Math.round(ROW * REG_CAP / 0.72); ctx.font = `${style} ${px}px Helvetica, Arial, "Liberation Sans", sans-serif`;
    let tw = Math.ceil(ctx.measureText(reg).width); let fh = ROW * REG_CAP, fw = flag ? fh * 1.9 : 0, gap = flag ? ROW * 0.35 : 0;
    let W = Math.ceil(tw + fw + gap + 8);
    if (W > WM) { const k = WM / W; px = Math.floor(px * k); fh *= k; fw *= k; gap *= k; ctx.font = `${style} ${px}px Helvetica, Arial, "Liberation Sans", sans-serif`; tw = Math.ceil(ctx.measureText(reg).width); W = Math.ceil(tw + fw + gap + 8); }
    ctx.save(); ctx.beginPath(); ctx.rect(x0, y0, CW, CH); ctx.clip(); ctx.textBaseline = 'alphabetic';
    const row = (yy, flagLeft, mirror) => {
      let x = x0 + 4; const base = yy + ROW * (0.5 + REG_CAP / 2);
      if (flag && flagLeft) { x += drawFlag(ctx, flag, x, base - fh, fh, mirror) + gap; }
      ctx.fillStyle = ink; ctx.fillText(reg, x, base); x += tw + gap;
      if (flag && !flagLeft) drawFlag(ctx, flag, x, base - fh, fh, mirror);
    };
    row(y0, flagFirst, false); row(y0 + ROW, !flagFirst, true);
    if (fleet) {
      const F = FLEET_W * ROW, f = (q) => `bold ${q}px Helvetica, Arial, "Liberation Sans", sans-serif`; let q = Math.round(ROW * FLEET_CAP / 0.72); ctx.font = f(q);
      const t = ctx.measureText(fleet).width; if (t > F - 6) { q = Math.floor(q * (F - 6) / t); ctx.font = f(q); }
      ctx.fillStyle = ink; for (const yy of [y0, y0 + ROW]) ctx.fillText(fleet, x0 + CW - F / 2 - ctx.measureText(fleet).width / 2, yy + ROW * (0.5 + FLEET_CAP / 2));
    }
    ctx.restore(); s.w = W; return W / ROW;
  }
  // a full atlas upload (new registrations are rare), called before the uniforms are filled: at once when letters of legible size
  // wait for it, and always in the film renderer (its clock stands still between the copies of a frame); else twice a second
  flush(now) {
    if (!this.dirty) return; const film = typeof window !== 'undefined' && window.SFO_FILM;
    if (!film && now - this.tUp < 0.5 && !this.slots.some(s => s.key !== null && !s.ready && s.score > 4)) return;
    this.tex.needsUpdate = true; this.dirty = false; this.tUp = now;
    for (const s of this.slots) if (s.key !== null && !s.ready) {
      s.ready = true; const o = this.byKey.get(s.key); if (o === s) continue;
      if (o && o.k >= s.k) continue; if (o) { o.key = null; o.ready = false; } this.byKey.set(s.key, s);   // from the small slot to the big one
    }
  }
}
let regAtlas = new RegAtlas();
// registration decal of one aircraft (js/live/aircraft.js regUniforms, replicated: see RegAtlas): place and size in model units, or null
function regOf(ac) {
  const reg = ac.registration ? ac.registration() : null; if (!reg) return null;
  const L = ac.liv; const P = regPlace(L && L.brand, ac.type);
  const F = ac._frame !== undefined ? ac._frame : liveryFrame(null, ac.modelKey); if (!P || !F) return null;
  const flag = P.flag || null, flagFirst = !!P.flag_first, no = fleetNumber(P, reg);
  return { key: reg + '|' + (flag || '') + '|' + (flagFirst ? 1 : 0) + '|' + (P.ink || '') + '|' + (no || '') + '|' + (P.style || ''), reg, flag, flagFirst, ink: P.ink, no, style: P.style, P, F };
}
function regU(ac, U) {
  U.regOn = 0; const q = regOf(ac), a = q && regAtlas.get(q.key); if (!a) return;
  const { P, F, no } = q, h = P.h * F.H / REG_CAP;
  (U.reg = U.reg || new THREE.Vector4()).set(P.sn * F.L, h * a.aspect, F.winY + P.dy * F.H, h);
  (U.regRect = U.regRect || new THREE.Vector4()).set(...a.rect); U.regOn = 1;
  const f = no ? P.fleet : null, h2 = f ? f.h * F.H / FLEET_CAP : 0; (U.reg2 = U.reg2 || new THREE.Vector4()).set(f ? f.sn * F.L - FLEET_W * h2 / 2 : 0, FLEET_W * h2, f ? F.winY + f.dy * F.H : 0, h2);
}
// what the aircraft of a frame ask of the atlas. view: { dir, fov (vertical, rad), asp, H (picture height in px) } or null (then by distance)
function regWants(list, camPos, view) {
  const out = [], th = view ? Math.tan(view.fov / 2) : 0.4, k = (view ? view.H : 720) / 2 / th, half = view ? Math.atan(th * Math.hypot(1, view.asp)) : Math.PI;
  for (const ac of list) {
    const M = ac.model; if (!M || ac.visible === false) continue;
    const v = [ac.pos[0] - camPos[0], ac.pos[1] - camPos[1], ac.pos[2] - camPos[2]], d = Math.max(3, Math.hypot(v[0], v[1], v[2]));
    const near = d < REG_DIST, L = ac.T.L; if (!near && L / 40 * k / d < REG_PX) continue;                // (cheap test first: letters are never as tall as 1/40 of the length)
    const q = regOf(ac); if (!q) continue;
    let px = q.P.h * q.F.H * (L / M.dims.L) * k / d; if (!near && px < REG_PX) continue;
    if (view) { const c = (v[0] * view.dir[0] + v[1] * view.dir[1] + v[2] * view.dir[2]) / d; if (d > 0.7 * L && Math.acos(Math.max(-1, Math.min(1, c))) - Math.asin(0.7 * L / d) > half) px *= 1e-3; }   // outside the picture
    if (ac.selected) px += 1e4; out.push({ ...q, px });
  }
  return out;
}
function procU(ac, U) {
  const P = ac.procUniforms(); liveryU(ac, U);
  U.bellyLine = P.uBellyLine;
  const v4 = (k, a) => { (U[k] = U[k] || new THREE.Vector4()).set(a[0], a[1], a[2], a[3]); };
  v4('dims', P.uDims); v4('win', P.uWin); v4('win2', P.uWin2); (U.winSize = U.winSize || new THREE.Vector2()).set(P.uWinSize[0], P.uWinSize[1]); (U.winSize2 = U.winSize2 || new THREE.Vector2()).set(P.uWinSize2[0], P.uWinSize2[1]);
  v4('doorsA', P.uDoors.slice(0, 4)); U.doorB = P.uDoors[4] ?? -100; v4('paneInfo', P.uPaneInfo); U.seed = P.uSeed;
  for (let i = 0; i < 9; i++) v4('q' + i, P.uPaneQ.slice(i * 4, i * 4 + 4));
}

// ---------------------------------------------------------------- livery textures: LRU on the GPU
// Brand x model livery textures are fetched by LiveAircraft (js/live/models.js getLiveryTexture keeps every record for the
// session; this renderer uploads each at once and drops its CPU copy). Review round 2: at daytime traffic the phone tier
// grew past 600 MB of textures and kept growing. Now a texture that no aircraft within its LOD distance has used for
// IDLE_S seconds is disposed (GPU memory freed) once the total is over the tier's budget (QUALITY3 livMB), and fetched
// again from its URL (browser cache) when an aircraft needs it; meanwhile that aircraft is drawn as the procedural
// airframe, as while a livery first loads.
const IDLE_S = 20;
class LiveryCache {
  constructor(budgetMB, maxTex, onEvict) { this.budget = (budgetMB || 256) * 1048576; this.maxTex = maxTex || 0; this.map = new Map(); this.onEvict = onEvict; this.tCheck = 0; }
  bytes() { let b = 0; for (const e of this.map.values()) if (e.state === 'ok') b += e.bytes; return b / 1048576; }
  // THREE.Texture for the aircraft's livery record, or null while it is (re)loading
  acquire(ac, now) {
    const rec = ac.livTex; if (!rec) return null;
    let e = this.map.get(rec);
    if (!e) {
      const tex = textureOf(rec, { anisotropy: 8, colorSpace: THREE.SRGBColorSpace }); if (!tex) return null; tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      const w = (rec.sw || rec.w || 1024), h = (rec.sh || rec.h || 1024);
      e = { rec, tex, url: ac._livTexKey, bytes: w * h * 4 * 1.34, last: now, state: 'ok' }; this.map.set(rec, e);
    }
    e.last = now;
    if (e.state === 'evicted') this.reload(e);
    return e.state === 'ok' ? e.tex : null;
  }
  reload(e) {
    if (!e.url || typeof fetch !== 'function' || typeof createImageBitmap !== 'function') return;
    e.state = 'loading';
    fetch(e.url).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); }).then(b => {
      const o = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
      return createImageBitmap(b, o).then(bmp => { const big = Math.max(bmp.width, bmp.height); if (!this.maxTex || big <= this.maxTex) return bmp; const k = this.maxTex / big; bmp.close(); return createImageBitmap(b, { ...o, resizeWidth: Math.round(bmp.width * k) || 1, resizeHeight: Math.round(bmp.height * k) || 1, resizeQuality: 'high' }); });
    }).then(bmp => {
      const t = e.tex; t.image = bmp; t.needsUpdate = true;
      t.onUpdate = () => { const img = t.image; if (img && img.close) { const w = img.width, h = img.height; setTimeout(() => img.close(), 1500); t.image = { width: w, height: h, isReleased: true }; } };
      e.state = 'ok';
    }).catch(err => { console.warn('[r3] livery re-fetch failed', e.url, err); e.state = 'evicted'; e.url = null; });
  }
  // once a second: over budget -> dispose the least recently used textures idle for more than IDLE_S
  evict(now) {
    if (now - this.tCheck < 1) return; this.tCheck = now;
    let total = 0; const ok = []; for (const e of this.map.values()) if (e.state === 'ok') { total += e.bytes; ok.push(e); }
    if (total <= this.budget) return;
    ok.sort((a, b) => a.last - b.last);
    for (const e of ok) {
      if (total <= this.budget || now - e.last < IDLE_S) break;
      if (!e.url) continue; // cannot be fetched again: keep
      if (this.onEvict) this.onEvict(e.tex);
      e.tex.dispose(); e.state = 'evicted'; total -= e.bytes;
    }
  }
}

// ---------------------------------------------------------------- scene objects per aircraft
export class AircraftRenderer {
  get wheels() { return SPIN.wheels; }
  get fans() { return SPIN.fans; }
  constructor(scene, { noiseTex, Q = null, renderer = null }) {
    this.scene = scene; this.noiseTex = noiseTex; this.Q = Q || {};
    this.group = new THREE.Group(); this.group.name = 'aircraft'; scene.add(this.group);
    this.entries = new Map(); this.realMats = new Map(); this.realGeo = new Map(); this.tipGeo = new Map();
    this.procDetailed = procMaterial(noiseTex, true); this.procSimple = procMaterial(noiseTex, false);
    this.livCache = new LiveryCache(this.Q.livMB, this.Q.maxTex, (tex) => this.dropMaterials(tex));
    this.decks = new FlightDecks(this.group, { on: this.Q.name !== 'low' });
    this.t0 = performance.now();
    if ((this.Q.maxPx || 0) >= 2e6 && !this.Q.lite) { regAtlas.tex.dispose(); regAtlas = new RegAtlas(4, 16, 4); }   // full tiers: 4 large + 48 slots, 22 MB (else 32 slots, 11 MB)
  }
  // one material per draw of a model (x livery texture); the livery replaces texture 0 of atlas draws. A neutral skin
  // (js/aircraft/liveries.js neutralTextureFor: the type's own window row, no titles) is drawn like the model's atlas,
  // with the brand's colours by zone (ACR_FS uLivTex = 0); a brand bake is the paint itself (uLivTex = 1).
  // clear: the same list without the dark flight-deck panes (draw tex -2), while js/three/deck.js draws the clear ones.
  materialsFor(model, livTex, neutral = false, clear = false) {
    const key = model.key + (model.flapRig ? '#' + model.flapRig.id : '') + (livTex ? ':' + livTex.uuid + (neutral ? ':n' : '') : '');
    let mats = this.realMats.get(key); if (mats) return clear ? mats.clear : mats;
    mats = model.draws.map(d => {
      const t = d.tex >= 0 && d.U.uAlbedo ? textureOf(d.U.uAlbedo, { anisotropy: 8, colorSpace: THREE.SRGBColorSpace }) : null; if (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
      const useLiv = !!(livTex && d.atlas);
      return realMaterial(useLiv ? livTex : t, useLiv && !neutral, !!d.atlas, !!(this.wheels && this.geometryFor(model).attributes.wheel), !!(this.fans && this.geometryFor(model).attributes.fan), model.flapRig || null);
    });
    mats.clear = mats.map((m, i) => (model.draws[i].tex === -2 ? FlightDecks.hidden : m));
    mats.livTex = livTex; this.realMats.set(key, mats); return clear ? mats.clear : mats;
  }
  // a livery texture was evicted: its materials go (rebuilt from the program cache when the texture is back)
  dropMaterials(tex) {
    for (const [k, mats] of this.realMats) if (mats.livTex === tex) { this.realMats.delete(k); for (const m of mats) m.dispose(); }
    for (const e of this.entries.values()) if (e.real && e.realLiv === tex) { e.group.remove(e.real); e.real = null; e.realModel = null; e.realLiv = null; }
  }
  geometryFor(model) {
    let g = this.realGeo.get(model); if (g) return g;
    g = geometryOf(model.mesh).clone(); g.clearGroups(); model.draws.forEach((d, i) => g.addGroup(d.first, d.count, i));
    if (this.wheels && model.dims.hasGear && g.index) { const w = this.wheels(g.attributes.position.array, g.attributes.extra.array, g.index.array, g.attributes.position.count); if (w) g.setAttribute('wheel', new THREE.BufferAttribute(w.attr, 3)); }
    if (this.fans && g.index) { const w = this.fans(g.attributes.position.array, g.attributes.extra.array, g.index.array, g.attributes.position.count, model.fans); if (w) g.setAttribute('fan', new THREE.BufferAttribute(w.attr, 3)); }
    g.computeBoundingSphere(); this.realGeo.set(model, g); return g;
  }
  // procedural wing-tip device at the model's own wing tip (js/live/aircraft.js items(): tipDeviceData, cached per model)
  tipFor(ac, M) {
    const tk = ac.T.fit && ac.T.fit.tipAdd; if (!tk || !M.tip) return null;
    const h = ac.T.wing && ac.T.wing.tipH || 2.4, u = 1 / (ac.T.L / M.dims.L); const key = M.key + ':' + tk + ':' + h.toFixed(2) + ':' + u.toFixed(4);
    let g = this.tipGeo.get(key); if (!g) { g = geometryFromData(tipDeviceData(tk, M.tip, h, u, true, TIP_WING[M.key] || TIP_WING.a)); this.tipGeo.set(key, g); }
    return g;
  }
  entry(ac) {
    let e = this.entries.get(ac); if (e) return e;
    e = { group: new THREE.Group(), real: null, realModel: null, proc: null, tip: null, parts: [], U: {}, LU: {} };
    e.group.matrixAutoUpdate = false; this.group.add(e.group);
    const body = new THREE.Mesh(geometryOf(ac.M.body), this.procSimple); body.matrixAutoUpdate = false; body.userData.acU = e.U; body.castShadow = body.receiveShadow = true; e.group.add(body); e.proc = body;
    const add = (list, kind) => list.forEach((p, i) => { const m = new THREE.Mesh(geometryOf(p.mesh), this.procSimple); m.matrixAutoUpdate = false; m.userData.acU = e.U; m.castShadow = m.receiveShadow = true; m.userData.part = { kind, i, p }; e.group.add(m); e.parts.push(m); });
    add(ac.M.gear, 'gear'); add(ac.M.flaps, 'flap'); add(ac.M.spoilers, 'spoiler');
    this.entries.set(ac, e); return e;
  }
  remove(ac) { const e = this.entries.get(ac); if (!e) return; this.group.remove(e.group); this.entries.delete(ac); }
  sync(list, camPos, view = null) {
    const now = (performance.now() - this.t0) / 1000; this.now = now;
    const alive = new Set(list);
    for (const ac of [...this.entries.keys()]) if (!alive.has(ac)) this.remove(ac);
    regAtlas.assign(regWants(list, camPos, view)); regAtlas.flush(now);
    gearPose.begin(); for (const ac of list) this.update(ac, camPos); gearPose.flush();
    this.livCache.evict(now);
  }
  // LiveAircraft.items() LOD rules: real model within lodDist (procedural airframe while a livery the model's own atlas
  // is wrong for is loading), procedural body beyond, nothing past farDist
  update(ac, camPos) {
    const e = this.entry(ac);
    const d = Math.hypot(camPos[0] - ac.pos[0], camPos[1] - ac.pos[1], camPos[2] - ac.pos[2]);
    e.group.visible = ac.visible !== false && d <= ac.farDist; if (!e.group.visible) return;
    const W = ac.matrix(); e.group.matrix.fromArray(W); e.group.matrixWorldNeedsUpdate = true;
    const shadow = d < ac.shadowDist;
    const M = ac.model; const near = !!M && d <= ac.lodDist;
    if (near && ac.updateLiveryTexture) ac.updateLiveryTexture(); // brand livery (async; ac.livTex once loaded)
    let liv = null, pending = near && !!(ac.liveryPending && ac.liveryPending());
    if (near && ac.livTex && !pending) { liv = this.livCache.acquire(ac, this.now); if (!liv && ac._ownAtlasWrong) pending = true; }
    const useReal = near && !pending;
    const fullProc = (!M && !ac.modelKey && d <= ac.lodDist) || (near && pending); // no imported model / livery pending
    if (useReal) {
      const neutral = !!ac._livNeutral; // js/live/aircraft.js updateLiveryTexture
      if (!e.real || e.realModel !== M) {
        if (e.real) e.group.remove(e.real);
        e.real = new THREE.Mesh(this.geometryFor(M), this.materialsFor(M, liv, neutral)); e.real.matrixAutoUpdate = false; e.real.userData.acU = e.U; e.group.add(e.real); e.realModel = M;
      }
      e.real.material = this.materialsFor(M, liv, neutral, this.decks.update(e, ac, M, d, shadow)); e.realLiv = liv; // cached: a map lookup per frame
      e.real.matrix.fromArray(ac.placement()); e.real.visible = true; e.real.castShadow = shadow; e.real.receiveShadow = true;
      realU(ac, e.U, e.LU); if (this.wheels) e.U.wheelS = (ac.wheelS || 0) * M.dims.L / ac.T.L; if (this.fans) { e.U.fanP = (ac.fanP || 0) % 1; e.U.fanS = (ac.fanS || 0) % 1; } regU(ac, e.U);
      // wing-tip device (procedural material, the livery's tail colour; placed with the model)
      const tg = this.tipFor(ac, M);
      if (tg) {
        if (!e.tip || e.tip.geometry !== tg) { if (e.tip) e.group.remove(e.tip); e.tip = new THREE.Mesh(tg, this.procSimple); e.tip.matrixAutoUpdate = false; e.tip.userData.acU = e.U; e.group.add(e.tip); }
        e.tip.matrix.fromArray(ac.placement()); e.tip.visible = true; e.tip.castShadow = shadow; e.tip.receiveShadow = true;
      } else if (e.tip) e.tip.visible = false;
    } else { if (e.real) e.real.visible = false; if (e.tip) e.tip.visible = false; this.decks.hide(e); }
    e.proc.visible = !useReal; e.proc.castShadow = shadow;
    if (!useReal) { procU(ac, e.U); e.proc.material = fullProc ? this.procDetailed : this.procSimple; }
    // procedural gear under gear-less imported models, and all moving parts of full procedural airframes
    for (const m of e.parts) {
      const { kind, p } = m.userData.part; let vis = false, L = null;
      if (kind === 'gear') { vis = ac.gear > 0.001 && ((useReal && !M.dims.hasGear) || fullProc) && gearPartShown(p, ac); if (vis) L = gearPartMatrix(p, ac);
        if (vis && p.wheel && this.wheels) L = m4.mul(L, rotAxisAbout([0, 0, 1], -((ac.wheelS || 0) / p.wheel.r) % 6.283185307179586, p.wheel.c)); }   // wheels of the drawn 787 gear (js/aircraft/model.js gear787) roll like the models' own
      else if (kind === 'flap' && fullProc) { vis = true; const dd = ac.flaps; const ang = dd * (p.kind === 'inboard' ? 0.52 : 0.45); L = m4.mul(m4.translate(-p.chord * 0.42 * dd, -p.chord * 0.1 * dd, 0), rotAxisAbout([0, 0, 1], ang, p.hinge)); }
      else if (kind === 'spoiler' && fullProc) { vis = true; const ax = [p.hinge2[0] - p.hinge[0], p.hinge2[1] - p.hinge[1], p.hinge2[2] - p.hinge[2]]; L = rotAxisAbout(ax, -p.side * 0.8 * ac.spoilers, p.hinge); }
      m.visible = vis; if (vis) { m.matrix.fromArray(L); m.castShadow = shadow; }
    }
  }
}
