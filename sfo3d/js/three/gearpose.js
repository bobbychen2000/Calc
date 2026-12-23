// The moving parts of the landing gears of all aircraft in view, for the vertex part of js/three/aircraft.js realMaterial: one
// float texture, one row per aircraft, three texels per bone (the rows of its 3 x 4 matrix; js/aircraft/gearrig.js bonePalette).
// Row 0 = "as built". Aircraft of one type share their material, so the matrices cannot be uniforms of it (onObjectUpdate
// serves single values only); the row number is the per-aircraft value. Uploaded only in frames in which a gear moves.
import { THREE } from './lib.js';
import { BONES } from '../aircraft/gearrig.js';
const N = BONES * 12;
export class GearPose {
  constructor(rows = 128) {
    this.rows = rows; this.data = new Float32Array(N * rows); this.next = 1; this.had = new Map();
    for (let r = 0; r < rows; r++) for (let b = 0; b < BONES; b++) for (let k = 0; k < 3; k++) this.data[r * N + b * 12 + k * 5] = 1;
    this.tex = new THREE.DataTexture(this.data, BONES * 3, rows, THREE.RGBAFormat, THREE.FloatType);
    Object.assign(this.tex, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, flipY: false }); this.tex.needsUpdate = true; this.dirty = false;
  }
  begin() { this.next = 1; this.had = new Map(); }
  /** palette of one aircraft (null = as built) -> its row */
  put(pal) {
    if (!pal) return 0; const q = this.had.get(pal); if (q) return q; if (this.next >= this.rows) return 0;
    const r = this.next++, o = r * N, d = this.data; this.had.set(pal, r);
    for (let i = 0; i < N; i++) if (d[o + i] !== pal[i]) { d.set(pal, o); this.dirty = true; break; }
    return r;
  }
  flush() { if (this.dirty) { this.tex.needsUpdate = true; this.dirty = false; } }
}
