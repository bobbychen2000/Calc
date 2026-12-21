// SHA Live 3D Phase 3 (package P3-C1): NOTAM effects for the scheduler (design s.2.5). New file, pure ES module (node +
// browser), no imports, integer times (ms). Input: the derived effect records of data/sha_sim_inputs.json `notams` (ids,
// windows, targets only; eAIP NOTAM Summary in force 2026-11-02 07:06Z, later NOTAMs not known).
//
//   kind                  used as
//   rwy_closed            closed runway (assignRunways `closed`), crossings of it only via target.crossingVia (F4551: H4 / H7)
//   rwy_no_landing        no landing on that runway in the window (F4550, before the replay days)
//   twy_closed            closed taxi links: the route table variant target.routesVariant (F4552), a second router
//   stand_closed          the stand is not used while closed (F4313: 267)
//   rapid_exit_distances, wip_area   no effect here (F4301 is in the exit table of the router; F4275 / F4276: none)
//
// A closure applies to a movement that STARTS (touchdown, off-block) inside its window or would reach the closed part inside
// it; a movement that began before the window finishes on its route (the works start when the last aircraft has passed) [inf].

const inW = (w, t) => t >= w[0] && t < w[1];
const hitW = (w, a, b) => w[0] < b && w[1] > a;

/**
 * notamIndex(notams) -> {closedRunways(t), landingWindows(runway), closedWindows(runway), noLandingWindows(runway),
 *   crossOnly(t, runway), variantAt(a, b), standClosed(stand, a, b), ids(t)}
 */
export function notamIndex(notams) {
  const L = (notams || []).filter(n => n && n.windows && n.windows.length);
  const rc = L.filter(n => n.kind === 'rwy_closed' && n.target && n.target.runway);
  const nl = L.filter(n => n.kind === 'rwy_no_landing' && n.target && n.target.runway);
  const tw = L.filter(n => n.kind === 'twy_closed' && n.target && n.target.routesVariant);
  const st = L.filter(n => n.kind === 'stand_closed' && n.target && n.target.stand != null);
  const winOf = (list, rw) => {
    const out = [];
    for (const n of list) if (n.target.runway === rw) for (const w of n.windows) out.push([w[0], w[1]]);
    return out.sort((a, b) => a[0] - b[0]);
  };
  const cache = new Map();
  const memo = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
  return {
    /** runway ids closed at t */
    closedRunways: (t) => { const o = []; for (const n of rc) if (!o.includes(n.target.runway) && n.windows.some(w => inW(w, t))) o.push(n.target.runway); return o; },
    /** closure windows of a runway [[a, b], ...] sorted */
    closedWindows: (rw) => memo('c' + rw, () => winOf(rc, rw)),
    /** windows without landings on a runway by NOTAM (not the closure itself) */
    noLandingWindows: (rw) => memo('n' + rw, () => winOf(nl, rw)),
    /** taxiway refs at which a closed runway may be crossed, or null (no restriction) */
    crossOnly: (t, rw) => { for (const n of rc) if (n.target.runway === rw && n.target.crossingVia && n.windows.some(w => inW(w, t))) return n.target.crossingVia.slice(); return null; },
    /** the route-table variant in force at any time of [a, b), or 'base' */
    variantAt: (a, b) => { for (const n of tw) if (n.windows.some(w => hitW(w, a, b))) return n.target.routesVariant; return 'base'; },
    variants: () => [...new Set(tw.map(n => n.target.routesVariant))].sort(),
    /** is a stand closed at any time of [a, b) */
    standClosed: (name, a, b) => { for (const n of st) if (String(n.target.stand) === String(name) && n.windows.some(w => hitW(w, a, b))) return true; return false; },
    ids: (t) => L.filter(n => n.windows.some(w => inW(w, t))).map(n => n.id),
  };
}
