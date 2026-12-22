// Monte Carlo reference for the light of a cirrus slab seen from below (js/env/atmo/cirrus.js slabL): conservative scattering with
// the same phase function, no ground, photon paths with a next-event estimate towards each viewing direction.
//   node tools/env/cirrus_mc.mjs [photons] [sine of the Sun's elevation]
// prints analytic / Monte Carlo per optical depth, view elevation and angle from the Sun (0.534 = the films' Sun, 32.3 deg)
import { icePhase, slabL, totalT, PHASE } from '../../js/env/atmo/cirrus.js';
import { rng } from '../../js/math.js';
const NP = +(process.argv[2] || 60000), R = rng(7), mu0 = +(process.argv[3] || 0.534), s0 = Math.sqrt(1 - mu0 * mu0);
const views = []; for (const el of [12, 32.3, 60, 88]) for (const az of [0, 25, 60, 120, 180]) { const e = el * Math.PI / 180, a = az * Math.PI / 180; views.push({ el, az, d: [-Math.cos(e) * Math.cos(a), -Math.cos(e) * Math.sin(a), -Math.sin(e)] }); }   // photon directions (down) of the light that reaches the eye
const sun = [-s0, 0, -mu0], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const hgS = (g) => { const x = (1 - g * g) / (1 - g + 2 * g * R()); return (1 + g * g - x * x) / (2 * g); };
let worst = 0, sq = 0; const rows = [];
for (const tau of [0.1, 0.3, 1, 2, 3, 5, 8, 12]) {
  const L = views.map(() => 0); let down = 0;
  for (let p = 0; p < NP; p++) {
    let t = 0, d = sun.slice();
    for (let n = 0; n < 400; n++) {
      t += -Math.log(1 - R()) * -d[2]; if (t >= tau) { down++; break; } if (t < 0) break;
      views.forEach((v, i) => { const mv = -v.d[2]; L[i] += icePhase(dot(d, v.d)) * Math.exp(-(tau - t) / mv) / mv; });
      const c = hgS(R() < PHASE.w ? PHASE.g1 : PHASE.g2), s = Math.sqrt(Math.max(0, 1 - c * c)), f = 2 * Math.PI * R(), [x, y, z] = d, q = Math.sqrt(Math.max(1e-12, 1 - z * z));
      d = Math.abs(z) > 0.99999 ? [s * Math.cos(f), s * Math.sin(f), Math.sign(z) * c] : [s * (x * z * Math.cos(f) - y * Math.sin(f)) / q + x * c, s * (y * z * Math.cos(f) + x * Math.sin(f)) / q + y * c, -s * Math.cos(f) * q + z * c];
    }
  }
  console.log(`tau ${tau}: total transmittance MC ${(down / NP).toFixed(3)}, delta-Eddington ${totalT(tau, mu0).toFixed(3)}`);
  views.forEach((v, i) => { const mc = L[i] / NP * mu0 / (4 * Math.PI), an = slabL(tau, mu0, -v.d[2], dot(sun, v.d)); rows.push([tau, v.el, v.az, mc, an]); worst = Math.max(worst, Math.abs(Math.log(an / mc))); sq += Math.log(an / mc) ** 2; });
  for (const el of [12, 32.3, 60, 88]) console.log(`   el ${String(el).padStart(4)}  ` + rows.filter(r => r[0] === tau && r[1] === el).map(r => `az ${r[2]}: ${r[3].toFixed(4)} x${(r[4] / r[3]).toFixed(2)}`).join('  '));
}
console.log(`analytic / Monte Carlo: largest ratio ${Math.exp(worst).toFixed(2)}, r.m.s. ${(100 * Math.sqrt(sq / rows.length)).toFixed(0)} %`);
