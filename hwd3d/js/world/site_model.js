// The switch between the airport model of phase 2 ('old') and the measured one of phase 4 ('new'); docs/phase4_design.md 3.2.
// SITE.ground     heights: straight lines between the FAA runway points | the laser survey (data/ground/)
// SITE.pavement   map ribbons and aprons | the measured surface (data/ground/pavement.js)
// SITE.buildings  map outlines, heights by rule | data/buildings/
// The default stays 'old' until the switch. For tests and pictures: ?site=new in the address, HWD_SITE=new in Node; a list takes single parts
// (?site=ground,pavement).
const DEFAULT = { ground: 'new', pavement: 'new', buildings: 'new' };
function asked() {
  try { if (typeof location !== 'undefined' && location.search) return new URLSearchParams(location.search).get('site'); } catch (e) { }
  return typeof process !== 'undefined' && process.env ? process.env.HWD_SITE || null : null;
}
export function siteModel(q = asked()) {
  if (!q) return { ...DEFAULT };
  if (q === 'new' || q === 'old') return { ground: q, pavement: q, buildings: q };
  const on = new Set(q.split(',')); return Object.fromEntries(Object.keys(DEFAULT).map(k => [k, on.has(k) ? 'new' : DEFAULT[k]]));
}
export const SITE = siteModel();
