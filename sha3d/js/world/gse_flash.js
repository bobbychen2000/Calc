// The amber warning light of bridges, tractors and airport vehicles, on simulated time: in a time-lapse it flashes as often as the simulated clock says and a picture shows the mean of
// what passed while it was exposed, in slow motion a flash is long, with the clock stopped it stands still. Pure (js/live/gates.js draws the glow, js/world/gse_shader.js the lamp).
// hz: 69 flashes a minute [inf]; fuse: more flashes than this in a second of real time are shown as their mean (a screen that flickers fast harms people)
export const FLASH = { hz: 1.15, fuse: 3, mean: 0.15625, src: 'inf' };
/** the lamp at x (flashes since any beginning): 0..1; its mean is FLASH.mean */
export const pulse = (x) => Math.max(0, 1 - Math.abs(x - Math.floor(x) - 0.5) * 3.2) ** 3;
/** the mean of the lamp over e flashes round x */
export function flash(x, e = 0) { if (!(e > 0.02)) return pulse(x); if (e >= 8) return FLASH.mean; const n = Math.ceil(e * 8) + 1; let s = 0; for (let i = 0; i < n; i++) s += pulse(x + e * ((i + 0.5) / n - 0.5)); return s / n; }
/** clock: tick(simulated ms, real ms) once a picture -> {x: flashes so far (less than 1000), e: flashes the picture sees}; film: window.SHA_FILM while the recorder runs */
export class FlashClock {
  constructor() { this.x = 0; this.e = 0; this.sim = null; this.real = 0; this.slow = 0; }
  tick(sim, real, film = null) {
    const d = this.sim === null ? 0 : (sim - this.sim) / 1000, r = (real - this.real) / 1000; if (film && film.on) { this.x = (sim / 1000 * FLASH.hz) % 1000; this.e = Math.abs(film.exposure || 0) * FLASH.hz; this.sim = sim; this.real = real; return this; }
    if (this.sim !== null && real === this.real && sim === this.sim) return this; if (r > 0) { const k = Math.min(1, r / 0.3), v = Math.abs(d) < 120 ? Math.abs(d) / r : 0; this.slow += (v - this.slow) * k; }   // (simulated seconds a second, smoothed)
    this.x = (sim / 1000 * FLASH.hz) % 1000; this.e = this.slow * FLASH.hz > FLASH.fuse ? 8 : Math.abs(d) < 1 ? Math.abs(d) * FLASH.hz : 0; this.sim = sim; this.real = real; return this;
  }
}
