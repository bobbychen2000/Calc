"""AirTrain guideway and stations of the 3-D landside asset (data/buildings3d/landside.glb). Pure numpy / shapely / scipy.

THE REFERENCE is the 2-D landside sheets (BL-01..03) and their data:
  guideway plan    SFO Museum 'AirTrain Rail' 1779914099 (data/sfo_airport.json) [obs]: one polygon (24 holes), single
                   4.8-5.1 m / twin 9.5-11.5 m (spec at_rail_polygon); built as drawn, clipped only where another asset
                   holds it (inside the ITB outline: data/buildings3d/itb.glb core block; inside the Garage A body)
  stations         the OLDER SFO Museum station polygons (1729791xxx: A / G right way round, BL-01 note), T1 / T2 / T3 on
                   the central garage ring, Garage G, Grand Hyatt, West Field Road in / out, Rental Car Center, LTP
  section          spec at_section / at_station_domestic [obs photos]: concrete deck, trough side walls, single-column T-piers
                   on the extension, glazed platform enclosures with a single-pitch roof (terminal-area stations), curved
                   metal canopies with platform-door cabins (RCC / LTP / West Field), the RCC cylindrical perforated tower
GUIDEWAY LEVEL. West of the terminals (x < -1745): the running surface measured in the 3DEP lidar along the OSM tracks (landside_lidar_measure.py)
[obs]. Elsewhere: not published anywhere except as station LEVELS (spec at_stations: CG Level 5, garages Level 7, ITB Level 4,
hotel 4th floor, LTP Level 5) and two conflicting general figures ("35 to 40 ft at its highest point" [pub, low] vs the
extension "50 ft above a public roadway" [pub]). The sheets draw placeholders (BL-03: CG L5 = 4/5 of 81 ft = 19.75 m;
garages L7 = 6/8 of the drum ring = 29.7 / 28.2 m; RCC platform = 3/4 of 54 ft = 12.35 m) [unk]. The 3-D needs ONE
continuous profile with physically possible grades, so the deck-top level is interpolated along the guideway (geodesic
distance inside the polygon) between station anchors (ANCHORS, each with its tag and reason; deviations from the sheet
placeholders are listed there and in the manifest).

Frames: world x east, z south, metres from the ARP (js/geo.js); every node has its own origin (landside_mesh.Frame).
"""
import json as _json
import math
import os
import sys

import numpy as np
import shapely
import shapely.prepared
from shapely import affinity
from shapely.geometry import LineString, MultiPolygon, Point, Polygon
from shapely.ops import unary_union

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(ROOT, 'tools', 'buildings'))
import draw_data as D  # noqa: E402
import draw_landside as DL  # noqa: E402
from draw_lib import FT  # noqa: E402
from landside_mesh import MB, Frame, boxm, cap, orient_all, polys, rings_of, tube  # noqa: E402

DECK_T = 1.6          # guideway deck depth (the app's 9.0-10.6 m slab, js/live/airport.js) [inf]
WALL_H = 1.1          # trough side wall above the deck top [obs: 3DEP lidar at the LTP station, wall top 14.55 over deck 13.48 m above grade;
#                       landside_lidar_obs.json stations.LTP]; level with the walkway (photos l1 / l5)
WALL_T = 0.25         # side wall thickness [inf]
WALKWAY_H = 1.1       # emergency walkway between the two tracks of twin sections, above the running surface [obs l1]; handrails
#                       1.07 m above it (posts every 3 m, top + mid rail, galvanised) [obs l1 / l5; spacing inf]
PAD_W, PAD_H, PAD_OFF = 0.60, 0.35, 0.95   # concrete running pads under the rubber tyres: 0.6 m wide, 0.35 m high (train roof 17.32 and platform
#                                            15.06 m over the 13.48 m deck, lidar) , +-0.95 m from the
#                                            track centre [obs l1 / l5 two pads + a centre guide rail; sizes inf]
PORTAL_H = 4.2        # clear height of the AirTrain portal into Garage A above the deck: CX-100 car ~3.4 m + headroom; photo l1
#                       shows a low opening at the track level [obs shape; height inf]
ENV_HW = PAD_OFF + PAD_W / 2 + 0.25   # = 1.5 m: the VEHICLE envelope's half-width about a track centre line (close-out r5 fix 2, the
#                       round-5 verifier: the keep-out cleared building faces out of the guideway STRUCTURE only - the Grand Hyatt
#                       corner and the Garage A LOD2 station shell still stood across the running track). The car body over its
#                       tyres on the running pads (outer pad edge PAD_OFF + PAD_W / 2 = 1.25 m) + 0.25 m body overhang and clearance
#                       [inf: the CX-100 car width is not sourced here]; from the running surface (deck + PAD_H) to deck + PORTAL_H
PIER_DX = 30.0        # pier spacing along the guideway [inf]; "single-column T-piers along the extension" [obs at_section]
PIER_D = 1.8          # pier column diameter (single track) [inf]; twin decks (width > 8 m): 2.4 m [inf]
CAP_D = 1.4           # pier cap depth below the deck [inf]
# close-out r3 (buildings-3): pier sites stay off the roads. b3d_integrate (2026-11-06 03:59Z) found 3 columns standing in road decks
# ((-1726.8, 427.2), (-1727.8, 530.2), (-1728.8, 456.2)) and caps 3.25 m over interchange_2_2 (8.6 m2 below 4.6 m): the pier sites
# were picked on the guideway skeleton only [inf]. Now a site is accepted only if its column (+ PIER_ROAD_CLEAR) touches no
# carriageway (data/sfo_landside.json roads, OSM centrelines buffered by their widths - at grade and elevated) and no road deck of
# data/buildings3d/roadways.glb (LOD0 deck tops), and its cap underside is >= CAP_ROAD_CLEAR above every deck under the cap; a
# rejected site no longer reserves its 30-m slot, so the next skeleton point is tried (spans may grow; reported in info).
PIER_ROAD_CLEAR = 0.5  # column face to a carriageway / deck edge [the finding: +0.5 m]
CAP_ROAD_CLEAR = 4.6   # cap underside over a road deck (Caltrans HDM 309.2, 15 ft; as tools/blender/roadways_net.CLEAR_MIN) [inf]
ENCL_H = 4.5          # platform enclosure height above the platform (BL-03 central garage: drawn 4.5 m) [unk]
TILE = 420.0          # guideway node tiles (m): one glTF node + LODs per tile [our choice]
RES = 1.0             # level raster resolution (m)
OBS_X = -1650.0       # west of it the deck level is observed (lidar); east of it interpolated between the station placeholders below
SMOOTH_SIG = 6.0      # lateral blending of the level field (m) [our choice]

# Network level placeholders (deck top = platform level), m above grade. CG L5 from BL-03 (4/5 of the published 81 ft,
# equal fifths [unk]); the garages A / G are put on the same network level because the Grand Hyatt station is 40 m along
# the same track from the Garage A station (BL-03's 6/8-of-the-drum placeholder 29.7 m would need a > 20 % grade); 19.75 m
# is inside the sheet's own [inf] range for Level 7 (6 rises x 3.05-3.5 m = 18.3-21.0 m).
CG_L5 = 81 * FT * 4 / 5
NET_LEVEL = CG_L5
ITB_L4 = 16.5        # ITB Level 4 [unk]: ITB L3 = 11.5 m [obs, spec_itb]; 16.5 keeps the guideway (deck + 1.1 m wall) inside
#                      the ITB core block of data/buildings3d/itb.glb (17.9 m placeholder)
RCC_PLATFORM = 8.84  # review r2: the l5 tower-top silhouette fit (landside_r2_obs.json l5_rake, rms 2.3 px) puts the high point of the
#                      raked top on the near (north) side, 17.05 m from the camera instead of 19.4: with the top at the DOF value
#                      the eye / platform is 0.84 m higher than the r1 solve [obs l5 + DOF, low]
#                    RCC station platform [obs l5 + DOF, low] (round 1: the l5 camera solved from the tower and the guideway
#                      vanishing point, landside_r1_obs.json photos.l5_camera: tower top (DOF TANK 18.3) 8.6 m above the eye, eye
#                      1.7 m above the platform); was 5.8 [inf] with the BL-02 tower D 6.5 (which puts the l5 camera inside the
#                      RCC); BL-03 draws a 3/4-of-54-ft placeholder (12.35 m [unk])
LTP_LEVEL = 50 * FT  # Long-Term Parking station: the extension runs "50 feet above a public roadway" [pub]; LTP garage Level 5
#                      (bridge) [pub], height unknown

# key: (sfom id, deck-top level, tag, note, station type)  ('dom' glazed enclosure + single-pitch roof; 'barrel' / 'vault' white
# barrel roof over the platform (vault: and the tracks) [obs NAIP]; 'canopy' curved
# canopy + door cabins; None = no station built (inside another asset))
STATIONS = {
    'T1': (1729791955, CG_L5, 'unk', 'central garage Level 5 [pub], 4/5 of 81 ft (BL-03 placeholder)', 'barrel'),
    'T2': (1729791959, CG_L5, 'unk', 'central garage Level 5 [pub], 4/5 of 81 ft (BL-03 placeholder)', 'barrel'),
    'T3': (1729791957, CG_L5, 'unk', 'central garage Level 5 [pub], 4/5 of 81 ft (BL-03 placeholder)', 'barrel'),
    'ITB_A': (1729791961, ITB_L4, 'unk', 'ITB Level 4 [pub]; height placeholder inside the itb.glb core block', None),
    'ITB_G': (1729791965, ITB_L4, 'unk', 'ITB Level 4 [pub]; height placeholder inside the itb.glb core block', None),
    'GAR_A': (1729791949, NET_LEVEL, 'inf', 'Garage A Level 7 [pub]; network level (BL-03 placeholder 29.7 m deviates: grade)', None),
    'GAR_G': (1729791947, NET_LEVEL, 'inf', 'Garage G Level 7 [pub]; network level (BL-03 placeholder 28.2 m deviates: grade)', 'vault'),
    'HYATT': (1729791967, NET_LEVEL, 'inf', 'hotel 4th floor via an enclosed bridge [pub]; network level (40 m from Garage A station)', 'dom'),
    'WFR_IN': (1729791953, None, 'obs', 'deck level from the 3DEP lidar (landside_lidar_obs.json guideway)', 'canopy'),
    'WFR_OUT': (1729791951, None, 'obs', 'deck level from the 3DEP lidar (landside_lidar_obs.json guideway)', 'canopy'),
    'RCC': (1729791943, None, 'obs', 'deck level from the 3DEP lidar: 7.65 m + platform 1.45 m = 9.1 m (photo l5 gave 8.84 m)', 'canopy'),
    'LTP': (1730051431, None, 'obs', 'deck level from the 3DEP lidar: 13.5 m, platform 15.06 m, trough-wall top 14.55 m ("50 feet above a public roadway" [pub])', 'ltp'),
}
_L5R = _json.load(open(os.path.join(HERE, 'landside_r2_obs.json')))['l5_rake']
RCC_TOWER = dict(D=4.7, top=None, centre=(-2280.5, -1073.7), rake=float(_L5R['rake']), high_bearing=float(_L5R['high_bearing']))
#   review r2 (finding 5): rake 2.55 m, highest toward bearing 353 (toward the l5 camera, north) - fitted to the photo-l5 top
#   silhouette (an arch highest mid-left, rms 2.3 px; r1's 2.5 m toward 236 deg gave a straight rising edge, rms 74 px)
#   D 4.7 at (-2280.5, -1073.7): the round lobe of the SFO Museum RCC station polygon (x -2282.8..-2278.1) [obs] - BL-02 E draws
#   D 6.5 [inf] at the DOF point (1.8 m east, inside the 1A +-6 m accuracy); the top cut by a raked plane, 2.5 m lower at the
#   front, highest toward bearing 236 deg (photo l5: the curved perforated hood rises to the right-back) [obs l5, low]; top = the DOF
#   TANK 60 ft [pub] (set below)


def struct_poly(sid):
    f = next(f for f in D.AIR['structures'] if f['id'] == sid)
    return unary_union([Polygon(p[0], p[1:]).buffer(0) for p in f['polys']])


RAIL_SFOM = struct_poly(1779914099)

# ---- guideway west of the terminals (v2, Dec 2026): OSM track centre lines + 3DEP lidar -------------------------------------------
# The SFO Museum polygon is drawn in WGS84 but read as NAD83 (the app's frame): it lies 1.25 / 0.5 m west / north of the lidar deck. The
# terminals and garages around the eastern part carry the same offset, so that part stays as drawn; between x -1745 and -1800 the
# polygon is eased onto the lidar position, and west of it the deck is the union of the eased polygon and the OSM tracks +- TRACK_HW
# (score against the lidar deck, tools/blender/landside_lidar_measure.py: 0.90-0.96 intersection over union, was 0.68-0.78); on the
# Long-Term Parking branch the tracks alone (the polygon there bridges the gap between the two decks) [obs OSM + lidar].
OSM = _json.load(open(os.path.join(HERE, 'landside_osm.json')))['ways']
OBS = _json.load(open(os.path.join(HERE, 'landside_lidar_obs.json')))
TRACK_HW = 2.7        # deck half-width about a track centre [obs lidar: best fit 2.7 m]
WEST_X, WEST_X1 = -1745.0, -1800.0
SFOM_SHIFT = (1.25, 0.5)     # datum shift of SFO Museum outlines onto the lidar / OSM position (applied to the assets west of x -1900)
LTP_Z = -1545.0              # north of it: Long-Term Parking branch
PLAT_DH = 1.45               # platform floor above the deck [obs lidar LTP 15.06 / 13.48 through the skylights; photo l5 RCC: 1.2]


def _warp(xy):
    s_ = np.clip((WEST_X - xy[:, 0]) / (WEST_X - WEST_X1), 0, 1)
    return xy + np.c_[s_ * SFOM_SHIFT[0], s_ * SFOM_SHIFT[1]]


def track_lines(yard=True):
    """OSM AirTrain track centre lines west of the terminals (world LineStrings; passages inside the maintenance facility left out)."""
    return {i: LineString(w['pts']) for i, w in OSM.items() if w['tags'].get('railway') == 'monorail' and 'tunnel' not in w['tags']
            and (yard or w['tags'].get('service') != 'yard')}


def _west_deck():
    from shapely.ops import linemerge
    ln = linemerge([l.intersection(shapely.box(-2600, -2600, WEST_X1 - 5, 600)) for l in track_lines().values()])
    trk = unary_union([l.buffer(TRACK_HW, cap_style=2, join_style=2, mitre_limit=2) for l in getattr(ln, 'geoms', [ln])] +
                      [Point(p).buffer(TRACK_HW) for l in track_lines().values() for p in l.coords[1:-1:4] if p[0] < WEST_X1 - 8])
    west = shapely.box(-2600, -2600, WEST_X1, 600); ltp = shapely.box(-2600, -2600, -1900, LTP_Z)
    pol = shapely.transform(RAIL_SFOM, _warp)
    a = trk.buffer(0.7, join_style=2).buffer(-0.7, join_style=2).intersection(ltp)
    b = unary_union([trk, pol.intersection(west)]).intersection(west.difference(ltp))
    b = b.buffer(0.35, join_style=2).buffer(-0.7, join_style=2).buffer(0.35, join_style=2)
    g = unary_union([a, b, pol.difference(west)]).buffer(0.02, join_style=2).buffer(-0.02, join_style=2)
    g = max(polys(g), key=lambda q: q.area) if len(polys(g)) > 1 and max(q.area for q in polys(g)) > 0.98 * g.area else g
    # slits narrower than 0.4 m and holes under 2 m2 are digitising noise
    return unary_union([Polygon(p.exterior, [h for h in p.interiors if Polygon(h).area > 2.0 and not Polygon(h).buffer(-0.2).is_empty]) for p in polys(g)]).simplify(0.06)


RAIL = _west_deck()
ST_POLY = {k: struct_poly(v[0]) for k, v in STATIONS.items()}
WEST_ST = ('WFR_IN', 'WFR_OUT', 'RCC', 'LTP')      # stations measured in the lidar: west_station / ltp_station, not the SFO Museum polygons
ITB_OUTLINE = unary_union([Polygon(p[0], p[1:]).buffer(0) for t in D.AIR['terminals'] if t['name'] == 'International Terminal'
                           for p in t['polys']])
_tk = next(d for d in D.LANDM['buildings']['rental_car_center']['dof'] if d['type'] == 'TANK')
RCC_TOWER['top'] = float(_tk['agl_m']); RCC_TOWER['world'] = list(RCC_TOWER['centre']); RCC_TOWER['dof_world'] = [float(v) for v in _tk['world']]
RCC_TOWER['oas'] = _tk['oas']


# ------------------------------------------------------------------------------------------------ level field
class Levels:
    """deck-top level over the guideway (+ station) polygons: geodesic interpolation between station anchors (two nearest
    anchors by distance inside the polygon, weights 1 / d: linear along the path between two stations)."""

    def __init__(self, region):
        import cv2
        from scipy.ndimage import distance_transform_edt
        from scipy.sparse import coo_matrix
        from scipy.sparse.csgraph import dijkstra
        x0, z0, x1, z1 = region.bounds
        self.x0, self.z0 = x0 - 4, z0 - 4
        W = int(math.ceil((x1 - x0 + 8) / RES)); H = int(math.ceil((z1 - z0 + 8) / RES))
        m = np.zeros((H, W), np.uint8)
        f = lambda r: np.array([[(x - self.x0) / RES - 0.5, (z - self.z0) / RES - 0.5] for x, z in r], np.float32)
        for p in polys(region):
            cv2.fillPoly(m, [np.round(f(p.exterior.coords) * 8).astype(np.int32)], 1, shift=3)
            for h in p.interiors:
                cv2.fillPoly(m, [np.round(f(h.coords) * 8).astype(np.int32)], 0, shift=3)
        self.mask = m.astype(bool)
        idx = -np.ones(m.shape, np.int64); n = int(self.mask.sum()); idx[self.mask] = np.arange(n)
        rows, cols, w = [], [], []
        for dr, dc, wt in ((0, 1, 1.0), (1, 0, 1.0), (1, 1, math.sqrt(2)), (1, -1, math.sqrt(2))):
            r0, r1, c0, c1 = max(0, -dr), H - max(0, dr), max(0, -dc), W - max(0, dc)
            a = idx[r0:r1, c0:c1]
            b = idx[r0 + dr:r1 + dr, c0 + dc:c1 + dc]
            ok = (a >= 0) & (b >= 0)
            rows.append(a[ok]); cols.append(b[ok]); w.append(np.full(int(ok.sum()), wt))
        r = np.concatenate(rows); c = np.concatenate(cols); ww = np.concatenate(w)
        self._edges = (r, c, ww)
        G = coo_matrix((np.r_[ww, ww], (np.r_[r, c], np.r_[c, r])), shape=(n, n)).tocsr()
        yy, xx = np.nonzero(self.mask)
        px = self.x0 + (xx + 0.5) * RES; pz = self.z0 + (yy + 0.5) * RES
        anchors = [(k, v[1]) for k, v in STATIONS.items() if v[1] is not None]
        pts = shapely.points(px, pz)
        # harmonic interpolation on the cell graph: the cells of each anchored station polygon are fixed at its level, every
        # other cell is the conductance-weighted mean of its neighbours (Laplace). Along a guideway this is linear between
        # two stations, level across the deck, continuous through junctions and constant beyond the last station.
        from scipy.sparse import diags
        from scipy.sparse.linalg import spsolve
        fixed = np.zeros(n, bool); hfix = np.zeros(n)
        for k, h in anchors:
            # the station's length along its axis, across the whole guideway there (both tracks of a twin section, +-12 m beyond
            # the polygon): a passing track beside the platform is at the platform level too
            mr = np.array(ST_POLY[k].minimum_rotated_rectangle.exterior.coords)[:4]
            e0, e1 = mr[1] - mr[0], mr[2] - mr[1]
            if np.hypot(*e0) < np.hypot(*e1): e0, e1 = e1, e0
            La, Wa = np.hypot(*e0), np.hypot(*e1); ua, ub = e0 / La, e1 / Wa; cc = mr.mean(0)
            d = np.c_[px - cc[0], pz - cc[1]]
            sel = (np.abs(d @ ua) <= La / 2) & (np.abs(d @ ub) <= Wa / 2 + 12.0)
            fixed |= sel; hfix[sel] = h
        # v2: west of the terminals the deck level is OBSERVED every 5 m along the tracks (3DEP lidar): every cell within 3 m of a
        # track takes the mean of the nearest samples; the harmonic fill only bridges the rest (yard fan, gaps between the decks)
        from scipy.spatial import cKDTree
        smp = np.array([q for t in OBS['guideway']['tracks'].values() for q in t if q[0] < OBS_X])
        d, j = cKDTree(smp[:, :2]).query(np.c_[px, pz], k=4)
        sel = d[:, 0] < 3.0
        w_ = 1.0 / np.maximum(d, 0.5) ** 2
        hfix[sel] = ((smp[j, 2] * w_).sum(1) / w_.sum(1))[sel]; fixed |= sel
        Wc = coo_matrix((np.r_[1 / ww, 1 / ww], (np.r_[r, c], np.r_[c, r])), shape=(n, n)).tocsr()
        Lap = (diags(np.asarray(Wc.sum(1)).ravel()) - Wc).tocsr()
        u = ~fixed
        hv = hfix.copy()
        comp_ok = np.ones(n, bool)
        A = Lap[u][:, u].tocsc(); b = -(Lap[u][:, fixed] @ hfix[fixed])
        # cells in components without any anchor would make A singular: give them a weak pull to NET_LEVEL
        A = A + diags(np.full(A.shape[0], 1e-9))
        b = b + 1e-9 * NET_LEVEL
        hv[u] = spsolve(A, b)
        self.anchor_d = {}
        # parallel decks a few metres apart (twin single tracks, separate polygon parts) are not graph neighbours and could take
        # different levels: a normalised Gaussian (sigma SMOOTH_SIG) over all guideway cells blends them; the platforms keep
        # their level (constant over the station length, checked by verify_landside.py)
        from scipy.ndimage import gaussian_filter
        g0 = np.zeros(m.shape, np.float64); g0[self.mask] = hv
        wsum = gaussian_filter(self.mask.astype(np.float64), SMOOTH_SIG / RES)
        gs = gaussian_filter(g0, SMOOTH_SIG / RES) / np.maximum(wsum, 1e-9)
        hv = gs[self.mask]
        grid = np.full(m.shape, np.nan, np.float32); grid[self.mask] = hv
        # fill outside the mask with the nearest inside value (vertices on / just outside the outline)
        _, (iy, ix) = distance_transform_edt(~self.mask, return_indices=True)
        self.grid = grid[iy, ix]
        self.hv = hv
        self.dt = distance_transform_edt(self.mask) * RES
        self.idx = idx

    def h(self, x, z):
        """bilinear deck-top level at world (x, z)."""
        fx = (np.asarray(x, float) - self.x0) / RES - 0.5; fz = (np.asarray(z, float) - self.z0) / RES - 0.5
        H, W = self.grid.shape
        ix = np.clip(np.floor(fx).astype(int), 0, W - 2); iz = np.clip(np.floor(fz).astype(int), 0, H - 2)
        tx = np.clip(fx - ix, 0, 1); tz = np.clip(fz - iz, 0, 1)
        g = self.grid
        return (g[iz, ix] * (1 - tx) * (1 - tz) + g[iz, ix + 1] * tx * (1 - tz) + g[iz + 1, ix] * (1 - tx) * tz + g[iz + 1, ix + 1] * tx * tz)

    def max_grade(self, pct=None):
        """largest level difference per metre along the guideway (graph edges between connected 1-m cells; cells across a
        narrow hole between two decks are not connected); pct: a percentile instead of the max."""
        r, c, ww = self._edges
        g = np.abs(self.hv[r] - self.hv[c]) / (ww * RES)
        return float(np.max(g) if pct is None else np.percentile(g, pct))


def skeleton(mask):
    """Zhang-Suen thinning of a boolean raster (numpy, vectorised)."""
    img = np.pad(mask.astype(np.uint8), 1)
    while True:
        changed = False
        for step in (0, 1):
            P = img
            p2 = P[:-2, 1:-1]; p3 = P[:-2, 2:]; p4 = P[1:-1, 2:]; p5 = P[2:, 2:]
            p6 = P[2:, 1:-1]; p7 = P[2:, :-2]; p8 = P[1:-1, :-2]; p9 = P[:-2, :-2]
            nb = [p2, p3, p4, p5, p6, p7, p8, p9]
            B = sum(n.astype(np.int32) for n in nb)
            seq = nb + [p2]
            A = sum(((seq[i] == 0) & (seq[i + 1] == 1)).astype(np.int32) for i in range(8))
            c = P[1:-1, 1:-1] == 1
            if step == 0:
                m = c & (B >= 2) & (B <= 6) & (A == 1) & (p2 * p4 * p6 == 0) & (p4 * p6 * p8 == 0)
            else:
                m = c & (B >= 2) & (B <= 6) & (A == 1) & (p2 * p4 * p8 == 0) & (p2 * p6 * p8 == 0)
            if m.any():
                img[1:-1, 1:-1][m] = 0; changed = True
        if not changed:
            break
    return img[1:-1, 1:-1].astype(bool)


# ------------------------------------------------------------------------------------------------ meshes
def facility_mouth():
    """the stretch of the maintenance facility's facade that the yard tracks run through (first to last building passage, + 3.5 m each way)"""
    a, b = (np.array(OSM[w]['pts'][0], float) for w in ('823277497', '823277494')); d = (b - a) / np.hypot(*(b - a))
    return a - d * 3.5, b + d * 3.5


def deck_shell(mb, F, poly_w, lev, mat_top='guideway_deck', mat_side='guideway', walls=True, seg=4.0, open_line=None, mouth=None):
    """guideway deck on a world polygon: top at lev.h, bottom DECK_T below, trough side walls WALL_H high on every edge.
    poly_w: world polygon (may have holes). Faces outward; all vertices follow the level field. mouth: the facade (two world
    points) of a building the tracks run into: the deck ends there without a side wall across the tracks."""
    from landside_mesh import tri_poly
    Pw = orient_all(shapely.segmentize(poly_w, seg))
    Lp = F.poly(Pw)
    H = lambda X, Y: float(lev.h(*F.W(X, Y)))
    inner = orient_all(Lp.buffer(-WALL_T, join_style=2)) if walls else Lp
    at_mouth = lambda a, b: False
    if walls and mouth is not None:
        m0, m1 = (np.array(F.L(*q)) for q in mouth); line = LineString([m0, m1]); d = np.array([-(m1 - m0)[1], (m1 - m0)[0]]) / np.hypot(*(m1 - m0))
        end = Lp.intersection(line.buffer(0.8, cap_style=2))
        if end.area > 1.0:
            inner = orient_all(unary_union([Lp] + [affinity.translate(end, *(d * q)) for q in (-0.6, -0.3, 0.3, 0.6)]).buffer(-WALL_T, join_style=2).intersection(Lp))
            at_mouth = lambda a, b: line.distance(Point(0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1]))) < 0.75 and abs(float(np.dot(np.subtract(b, a), d))) < 0.5 * math.hypot(b[0] - a[0], b[1] - a[1])
    # top cap (inside the side walls) and bottom cap (whole outline)
    for p in polys(inner):
        p = orient_all(shapely.segmentize(p, seg))
        for t in tri_poly(p):
            mb.face([(q[0], q[1], H(*q)) for q in t], mat_top, [(q[0] / 6.0, q[1] / 6.0) for q in t])
    for p in polys(Lp):
        for t in tri_poly(p):
            t2 = t[::-1]
            mb.face([(q[0], q[1], H(*q) - DECK_T) for q in t2], mat_side, [(q[0] / 6.0, q[1] / 6.0) for q in t2])
    # outer faces: deck edge + side wall (one face per edge, deck bottom -> wall top)
    top_off = WALL_H if walls else 0.0
    for p in polys(Lp):
        for ring in rings_of(p):
            n = len(ring); s = 0.0
            for i in range(n):
                a, b = ring[i], ring[(i + 1) % n]
                L = math.hypot(b[0] - a[0], b[1] - a[1])
                if L < 1e-3: continue
                ha, hb = H(*a), H(*b)
                if open_line is not None and open_line.distance(Point(*F.W(0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1])))) < 0.05:
                    s += L; continue          # cut by another asset (the deck continues inside it): no end face
                to = 0.0 if at_mouth(a, b) else top_off
                mb.face([(a[0], a[1], ha - DECK_T), (b[0], b[1], hb - DECK_T), (b[0], b[1], hb + to), (a[0], a[1], ha + to)], mat_side,
                        [(s / 4.0, -DECK_T / 4.0), ((s + L) / 4.0, -DECK_T / 4.0), ((s + L) / 4.0, to / 4.0), (s / 4.0, to / 4.0)])
                s += L
    if not walls:
        return
    # wall coping (ring between outline and inner) and inner faces of the walls
    ring_poly = orient_all(Lp.difference(inner))
    for t in tri_poly(ring_poly):
        mb.face([(q[0], q[1], H(*q) + WALL_H) for q in t], 'coping', [(q[0] / 3.0, q[1] / 3.0) for q in t])
    for p in polys(inner):
        for ring in rings_of(p):
            n = len(ring)
            for i in range(n):
                a, b = ring[i], ring[(i + 1) % n]
                if math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-3: continue
                if open_line is not None and open_line.distance(Point(*F.W(0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1])))) < WALL_T + 0.05:
                    continue
                if at_mouth(a, b): continue
                ha, hb = H(*a), H(*b)
                mb.face([(b[0], b[1], hb), (a[0], a[1], ha), (a[0], a[1], ha + WALL_H), (b[0], b[1], hb + WALL_H)], mat_side,
                        [(0, 0), (1, 0), (1, 0.3), (0, 0.3)])


BEAM_IN, BEAM_W, BEAM_H = 2.4, 0.22, 0.30   # centre guide rail: on the track centre line 2.4 m in from the deck edge (a 4.8-m single
#                                           track), 0.22 m wide, 0.30 m above the running surface (photos l1 / l5: a low steel guide /
#                                           power rail between the running pads; r1: was a 0.8-m beam that read as a wall) [obs, sizes inf]


def _strip(mb, F, lev, strip_w, z_off, h, mat, top_mat=None, seg=4.0, sides=True):
    """raised strip on the deck (world polygon) from the deck top + z_off to + z_off + h, following the level field."""
    from landside_mesh import tri_poly
    strip_w = orient_all(shapely.segmentize(strip_w, seg))
    Lp = F.poly(strip_w)
    H = lambda X, Y: float(lev.h(*F.W(X, Y)))
    for p in polys(Lp):
        if p.area < 0.2: continue
        for t in tri_poly(p):
            mb.face([(q[0], q[1], H(*q) + z_off + h) for q in t], top_mat or mat, [(q[0] / 4.0, q[1] / 4.0) for q in t])
        if not sides: continue
        for ring in rings_of(p):
            n = len(ring)
            for i in range(n):
                a, b = ring[i], ring[(i + 1) % n]
                if math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-3: continue
                ha, hb = H(*a), H(*b)
                mb.face([(a[0], a[1], ha + z_off), (b[0], b[1], hb + z_off), (b[0], b[1], hb + z_off + h), (a[0], a[1], ha + z_off + h)], mat,
                        [(0, 0), (1, 0), (1, 0.2), (0, 0.2)])


def vehicle_envelope(rail_w, lev, seg=4.0):
    """close-out r5 fix 2: the AirTrain VEHICLE envelope as a closed prism soup (n, 3, 3) in world (x, height, z): over each
    track (the deck polygon offset BEAM_IN inwards = the track centre lines, as guide_beams) +-ENV_HW in plan - i.e. the deck
    minus a BEAM_IN - ENV_HW edge band and minus the zone between twin tracks - from the running surface (deck + PAD_H, faces
    down) to deck + PORTAL_H (faces up), vertical sides. The deck's clipped ends (portals into a body / the ITB) stay
    BEAM_IN - ENV_HW short of the cut: the designed portal openings are not touched."""
    from landside_mesh import tri_poly
    e0 = BEAM_IN - ENV_HW
    env = rail_w.buffer(-e0, join_style=2).difference(rail_w.buffer(-(2 * BEAM_IN - e0), join_style=2))
    west = shapely.box(-2600, -2600, WEST_X1, 600)          # v2: west of the terminals the track lines are known (OSM)
    env = unary_union([env.difference(west), unary_union(list(track_lines().values())).buffer(ENV_HW, cap_style=2).intersection(rail_w).intersection(west)])
    env = orient_all(shapely.segmentize(env.buffer(0), seg))
    T = []
    H = lambda x, z: float(lev.h(x, z))
    for p in polys(env):
        if p.area < 0.5: continue
        for t in tri_poly(p):
            hb = [H(*q) + PAD_H for q in t]; ht = [H(*q) + PORTAL_H for q in t]
            bot = np.array([[q[0], h, q[1]] for q, h in zip(t, hb)]); top = np.array([[q[0], h, q[1]] for q, h in zip(t, ht)])
            if np.cross(bot[1] - bot[0], bot[2] - bot[0])[1] > 0: bot = bot[::-1]
            if np.cross(top[1] - top[0], top[2] - top[0])[1] < 0: top = top[::-1]
            T += [bot, top]
        for ring in rings_of(p):
            for i in range(len(ring)):
                a, b = ring[i], ring[(i + 1) % len(ring)]
                if math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-3: continue
                A0 = [a[0], H(*a) + PAD_H, a[1]]; B0 = [b[0], H(*b) + PAD_H, b[1]]; A1 = [a[0], H(*a) + PORTAL_H, a[1]]; B1 = [b[0], H(*b) + PORTAL_H, b[1]]
                T += [np.array([A0, B0, B1]), np.array([A0, B1, A1])]
    return np.array(T) if T else np.zeros((0, 3, 3))


def guide_beams(mb, F, poly_w, lev, seg=4.0, lod=0, rails=None):
    """track furniture (LOD0 / LOD1): centre guide rail (LOD0) + two running pads per track on the track centre lines (the deck
    boundary offset BEAM_IN inwards: single and twin sections alike); on twin sections the walkway between the tracks (the deck
    offset 3.7 m inwards, raised WALKWAY_H) with handrails on both edges (LOD0, into `rails`)."""
    west = shapely.box(-2600, -2600, WEST_X1, 600)
    pw = poly_w.intersection(west)
    if pw.area > 1.0:
        # v2: west of the terminals the track centre lines are the OSM tracks themselves (they run on through switches and onto the
        # yard fan); two pads and the guide rail each, side faces included on LOD0 (0.35-m plinths)
        tl = unary_union(list(track_lines().values())).intersection(pw.buffer(0.1))
        off = lambda r: tl.buffer(r, cap_style=2, join_style=2, mitre_limit=2)
        rail_z = orient_all(off(BEAM_W / 2).intersection(pw.buffer(-0.3)).buffer(0))
        pads_w = orient_all(off(PAD_OFF + PAD_W / 2).difference(off(PAD_OFF - PAD_W / 2)).intersection(pw.buffer(-0.3)).buffer(0))
        if lod == 0: _strip(mb, F, lev, rail_z, 0.0, PAD_H + BEAM_H, 'guide_rail', seg=max(seg, 6.0))
        _strip(mb, F, lev, pads_w, 0.0, PAD_H, 'running_pad', seg=max(seg, 8.0), sides=lod == 0)
        # emergency walkway between twin tracks: the strip of deck farther than 2.75 m from every track, as wide as the gap
        wk_ = orient_all(pw.buffer(-1.0).difference(off(TRACK_HW - 0.15)).buffer(-0.12).buffer(0.12, join_style=2).buffer(0))
        wk_ = unary_union([q for q in polys(wk_) if q.area > 3.0 and q.area < 160.0]) if not wk_.is_empty else wk_
        if not wk_.is_empty: _strip(mb, F, lev, wk_, 0.0, WALKWAY_H, 'walkway', top_mat='walkway', seg=seg)
        poly_w = poly_w.difference(west)
        if poly_w.area < 1.0: return
    inner = poly_w.buffer(-BEAM_IN, join_style=2)
    if inner.is_empty: return
    lines = inner.boundary
    clipz = poly_w.buffer(-1.2)
    if lod == 0:
        strip = orient_all(lines.buffer(BEAM_W / 2, cap_style=2, join_style=2).intersection(clipz).buffer(0))
        _strip(mb, F, lev, strip, 0.0, PAD_H + BEAM_H, 'guide_rail', seg=max(seg, 6.0))
    outer = lines.buffer(PAD_OFF + PAD_W / 2, cap_style=2, join_style=2).difference(lines.buffer(PAD_OFF - PAD_W / 2, cap_style=2, join_style=2))
    pads = orient_all(outer.intersection(poly_w.buffer(-0.35)).buffer(0))
    _strip(mb, F, lev, pads, 0.0, PAD_H, 'running_pad', seg=max(seg, 8.0), sides=False)     # 0.12-m pads: top faces only
    walk = poly_w.buffer(-3.7, join_style=2)
    walk = orient_all(walk.buffer(0.4, join_style=2).intersection(poly_w.buffer(-3.3, join_style=2)).buffer(0)) if not walk.is_empty else walk
    if walk.is_empty: return
    _strip(mb, F, lev, walk, 0.0, WALKWAY_H, 'walkway', top_mat='walkway', seg=seg)
    if lod != 0 or rails is None: return
    H = lambda X, Y: float(lev.h(*F.W(X, Y)))
    for p in polys(walk):
        if p.area < 4.0: continue
        for ring in [p.exterior] + list(p.interiors):
            ln = LineString(ring.coords).buffer(0).exterior if False else LineString(ring.coords)
            L = ln.length
            if L < 3.0: continue
            ts = np.arange(0.0, L, 3.0)
            pts = [ln.interpolate(t) for t in ts]
            # posts (two crossed quads) and two rails as thin vertical strips (doubleSided 'handrail')
            for q in pts:
                X, Y = F.L(q.x, q.y); h0 = H(X, Y) + WALKWAY_H
                for dx, dy in ((0.03, 0.0), (0.0, 0.03)):
                    rails.face([(X - dx, Y - dy, h0), (X + dx, Y + dy, h0), (X + dx, Y + dy, h0 + 1.07), (X - dx, Y - dy, h0 + 1.07)], 'handrail',
                               [(0, 0), (1, 0), (1, 1), (0, 1)])
            for i in range(len(pts)):
                q0, q1 = pts[i], pts[(i + 1) % len(pts)] if i + 1 < len(pts) else ln.interpolate(L)
                A = F.L(q0.x, q0.y); Bq = F.L(q1.x, q1.y)
                ha, hb = H(*A) + WALKWAY_H, H(*Bq) + WALKWAY_H
                for zr in (1.07, 0.55):
                    rails.face([(A[0], A[1], ha + zr - 0.05), (Bq[0], Bq[1], hb + zr - 0.05), (Bq[0], Bq[1], hb + zr), (A[0], A[1], ha + zr)], 'handrail',
                               [(0, 0), (1, 0), (1, 0.1), (0, 0.1)])


def inter_walk(mb, rails, F, lev, walk_w, lod=0):
    """emergency walkways beside the single-track troughs east of the Garage A station (review r2, finding 1; photo l1: a narrow
    walkway ~1.5-2 m wide beside the camera's track with a galvanised cable rail on its open edge, open air below and beyond it):
    a 0.25-m slab cantilevered from the trough at the walkway level (+WALKWAY_H, level with the trough-wall tops), its open edge
    with posts every 1.5 m, a top rail and four cables [obs l1; post spacing / cable count from l1, low]. The strip between the
    walkways stays open (r1 had a 656-m2 deck at track level there)."""
    from landside_mesh import tri_poly
    walk_w = orient_all(walk_w.buffer(0))
    if walk_w.is_empty: return 0.0
    SL = 0.25
    _strip(mb, F, lev, walk_w, WALKWAY_H - SL, SL, 'walkway', top_mat='walkway', seg=4.0)
    H = lambda X, Y: float(lev.h(*F.W(X, Y)))
    Lp = F.poly(orient_all(shapely.segmentize(walk_w, 4.0)))
    for p in polys(Lp):
        if p.area < 0.2: continue
        for t in tri_poly(p):
            mb.face([(q[0], q[1], H(*q) + WALKWAY_H - SL) for q in t][::-1], 'guideway', [(q[0] / 4.0, q[1] / 4.0) for q in t][::-1])
    if lod != 0 or rails is None: return float(walk_w.area)
    rail_near = RAIL.buffer(0.3, join_style=2)
    for p in polys(walk_w):
        if p.area < 4.0: continue
        ring = np.array(p.exterior.coords)
        for i in range(len(ring) - 1):
            a, b = ring[i], ring[i + 1]
            Ls = float(np.hypot(*(b - a)))
            if Ls < 3.0: continue
            if rail_near.contains(Point(*(0.5 * (a + b)))): continue          # the edge against the trough: no rail
            ts = np.arange(0.2, Ls - 0.19, 1.5)
            d = (b - a) / Ls; nrm = np.array([d[1], -d[0]])
            if p.contains(Point(*(0.5 * (a + b) + nrm * 0.3))): nrm = -nrm
            pts = [a + d * t - nrm * 0.08 for t in ts] + [b - d * 0.2 - nrm * 0.08]
            for q in pts:
                X, Y = F.L(*q); h0 = H(X, Y) + WALKWAY_H
                for dx, dy in ((0.04, 0.0), (0.0, 0.04)):
                    rails.face([(X - dx, Y - dy, h0), (X + dx, Y + dy, h0), (X + dx, Y + dy, h0 + 1.07), (X - dx, Y - dy, h0 + 1.07)], 'handrail',
                               [(0, 0), (1, 0), (1, 1), (0, 1)])
            for j in range(len(pts) - 1):
                A_ = F.L(*pts[j]); B_ = F.L(*pts[j + 1])
                ha, hb = H(*A_) + WALKWAY_H, H(*B_) + WALKWAY_H
                for zr, th in ((1.07, 0.05), (0.85, 0.012), (0.65, 0.012), (0.45, 0.012), (0.25, 0.012)):
                    rails.face([(A_[0], A_[1], ha + zr - th), (B_[0], B_[1], hb + zr - th), (B_[0], B_[1], hb + zr), (A_[0], A_[1], ha + zr)],
                               'handrail', [(0, 0), (1, 0), (1, 0.1), (0, 0.1)])
    return float(walk_w.area)


def road_obstacles():
    """(carriageway + road-deck plan union, LOD0 deck-top triangles in world metres (N, 3, 3), source note) for the pier test."""
    import json, struct
    roads = json.load(open(os.path.join(ROOT, 'data', 'sfo_landside.json')))['roads']
    foot = [LineString(r['pts']).buffer(0.5 * float(r['w']), cap_style=2) for r in roads if len(r['pts']) >= 2 and r.get('w')]
    tris = np.zeros((0, 3, 3))
    path = os.path.join(ROOT, 'data', 'buildings3d', 'roadways.glb')
    if os.path.exists(path):
        data = open(path, 'rb').read(); clen = struct.unpack_from('<I', data, 12)[0]
        j = json.loads(data[20:20 + clen]); off = 20 + clen; blen = struct.unpack_from('<I', data, off)[0]; b = data[off + 8: off + 8 + blen]
        CT = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}; NC = {'SCALAR': 1, 'VEC3': 3}

        def acc(i):
            a = j['accessors'][i]; bv = j['bufferViews'][a['bufferView']]; n = NC[a['type']]; dt = CT[a['componentType']]
            st = bv.get('byteOffset', 0) + a.get('byteOffset', 0); stride = bv.get('byteStride', 0)
            if stride and stride != n * np.dtype(dt).itemsize:
                raw = np.frombuffer(b, np.uint8, count=stride * a['count'], offset=st).reshape(a['count'], stride)
                return raw[:, :n * np.dtype(dt).itemsize].copy().view(dt).reshape(a['count'], n)
            return np.frombuffer(b, dt, count=a['count'] * n, offset=st).reshape(a['count'], n)

        def nmat(n):
            M = np.eye(4)
            if 'matrix' in n: return np.array(n['matrix']).reshape(4, 4).T
            x, y, z, w = n.get('rotation', [0, 0, 0, 1])
            R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                          [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
            M[:3, :3] = R @ np.diag(n.get('scale', [1, 1, 1])); M[:3, 3] = n.get('translation', [0, 0, 0]); return M
        mats = [m.get('name', '') for m in j.get('materials', [])]
        out = []

        def walk(i, M, lod):
            n = j['nodes'][i]; Mi = M @ nmat(n); nm = n.get('name', '')
            if nm.startswith('LOD') and nm[3:4].isdigit(): lod = int(nm[3])
            if 'mesh' in n and lod == 0:
                for pr in j['meshes'][n['mesh']]['primitives']:
                    if not mats[pr.get('material', 0)].startswith('deck'): continue
                    P = acc(pr['attributes']['POSITION']).astype(np.float64); P = (Mi[:3, :3] @ P.T).T + Mi[:3, 3]
                    T = P[acc(pr['indices']).ravel().astype(np.int64).reshape(-1, 3)]
                    nn = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); up = nn[:, 1] / (np.linalg.norm(nn, axis=1) + 1e-12) > 0.9
                    out.append(T[up])
            for c in n.get('children', []): walk(c, Mi, lod)
        for r in j['scenes'][j.get('scene', 0)]['nodes']: walk(r, np.eye(4), None)
        if out:
            tris = np.concatenate(out)
            foot.append(unary_union([Polygon(t[:, [0, 2]]).buffer(0.01) for t in tris]))
    return unary_union(foot), tris, 'data/sfo_landside.json roads + data/buildings3d/roadways.glb LOD0 deck tops (%d)' % len(tris)


def pier_conflict(x, z, w, d, h, obs, cols=None):
    """None if a pier at (x, z) (deck bottom h above grade, deck width w, guideway direction d) is clear of the roads, else the
    reason: 'column' (a column + PIER_ROAD_CLEAR on a carriageway / deck) or 'cap' (cap underside < CAP_ROAD_CLEAR over a deck).
    cols: column offsets across the guideway (None: one column on the centre line, the T-pier; else a straddle bent whose cap
    beam spans the columns)."""
    foot_p, tris, lo, hi = obs
    D_ = PIER_D if w < 8.0 else 2.4
    dl = np.array(d, float) / (np.linalg.norm(d) + 1e-12); n = np.array([-dl[1], dl[0]]); p = np.array([x, z], float)
    for o in (cols or [0.0]):
        if foot_p.intersects(Point(*(p + n * o)).buffer(D_ / 2 + PIER_ROAD_CLEAR, 16)): return 'column'
    if len(tris):
        a0, a1 = (-max(D_ + 0.6, w - 0.8) / 2, max(D_ + 0.6, w - 0.8) / 2) if not cols else (min(cols) - D_ / 2 - 0.3, max(cols) + D_ / 2 + 0.3)
        cap = Polygon([tuple(p + n * a + dl * c * 1.0) for a, c in ((a0, -1), (a1, -1), (a1, 1), (a0, 1))])
        x0, z0, x1, z1 = cap.bounds
        m = (hi[:, 0] > x0) & (lo[:, 0] < x1) & (hi[:, 1] > z0) & (lo[:, 1] < z1)
        zc = h - CAP_D
        for t in tris[m]:
            top = float(t[:, 1].max()) - 3.0                        # GROUND_Y 3.0
            if zc - top < CAP_ROAD_CLEAR and Polygon(t[:, [0, 2]]).buffer(0).intersects(cap): return 'cap'
    return None


STRADDLE_MAX = 18.0   # straddle-bent column offset limit from the guideway centre line [inf: ~36-m cap beams over a carriageway]


def straddle_cols(x, z, w, d, h, obs):
    """a straddle bent where a T-pier column would stand on a road: the nearest clear column position on each side of the
    guideway (0.5-m steps, between the deck edge and STRADDLE_MAX), whose cap beam clears every deck under it; None if none."""
    D_ = PIER_D if w < 8.0 else 2.4
    out = []
    for side in (-1.0, 1.0):
        hit = None
        for o in np.arange(w / 2 + D_ / 2 + 0.3, STRADDLE_MAX + 1e-6, 0.5):
            if pier_conflict(x, z, w, d, h, obs, cols=[side * o]) is None: hit = side * o; break
        if hit is None: return None
        out.append(float(hit))
    return out if pier_conflict(x, z, w, d, h, obs, cols=out) is None else None


def pier(mb, F, site, lev, sides=10, cap_box=True):
    """single-column T-pier: column from grade to the cap, cap beam across the deck under its bottom; or (close-out r3) a
    straddle bent: site['cols'] columns off the centre line and a cap beam spanning them under the deck."""
    x, z, w, d = site['x'], site['z'], site['w'], site['dir']
    h = float(lev.h(x, z)) - DECK_T
    if h < 3.0: return
    c = F.L(x, z)
    D_ = PIER_D if w < 8.0 else 2.4
    zc = h - CAP_D
    dl = np.array([d[0], -d[1]])            # world dir -> local XY (z south -> Y north)
    n = np.array([dl[1], -dl[0]])
    cols = site.get('cols')
    if cols:
        # local n = world (-d1, d0)? world n = (-d[1], d[0]) -> local (wx, -wz) = (-d[1], -d[0])
        nl = np.array([-d[1], -d[0]])
        for o in cols:
            q = (c[0] + nl[0] * o, c[1] + nl[1] * o)
            tube(mb, [(q[0], q[1], 0.0), (q[0], q[1], zc + 0.05)], D_ / 2, sides, 'guideway', tile=3.0)
        mid = np.array(c) + nl * 0.5 * (cols[0] + cols[1])
        L = abs(cols[1] - cols[0]) + D_ + 0.6
        boxm(mb, mid, nl, L, 2.0, (zc, h - 0.02), 'guideway', (4.0, 4.0), top=True, bottom=True)
        return
    tube(mb, [(c[0], c[1], 0.0), (c[0], c[1], zc + 0.05)], D_ / 2, sides, 'guideway', tile=3.0)
    if cap_box:
        boxm(mb, c, n, max(D_ + 0.6, w - 0.8), 2.0, (zc, h - 0.02), 'guideway', (4.0, 4.0), top=False, bottom=True)


WEST_DX = 27.0        # pier spacing along the tracks west of the terminals [inf; NAIP / lidar show single bents only at the two places below]
WEST_SEEN = [(-2180.3, -1747.5), (-2156.7, -1712.9)]     # bents seen in the lidar (cap beams between the separated decks) [obs]


def west_piers(rail_b, lev, obs, blocked):
    """pier sites west of the terminals (v2): one bent every WEST_DX m of TRACK (measured along the guideway, not straight-line slots:
    the old rule left spans up to 151 m), at both ends of every deck, at the observed bents; each is the chord of the deck across the
    track, so twin decks share one bent. A site on a road moves along the track (+-12 m) before it becomes a straddle bent."""
    west = shapely.box(-2600, -2600, WEST_X1, 600)
    deck = orient_all(rail_b.intersection(west).buffer(0)); sites, notes = [], dict(moved=0, straddle=0, skipped=0)
    from shapely.ops import linemerge
    lines = linemerge([l.intersection(deck.buffer(0.5)) for l in track_lines().values() if not l.intersection(deck.buffer(0.5)).is_empty])
    lines = sorted([l for l in getattr(lines, 'geoms', [lines]) if l.length > 1.0], key=lambda l: -l.length)

    def chord(ln, s_):
        p = np.array(ln.interpolate(s_).coords[0]); a, b = np.array(ln.interpolate(max(0, s_ - 1.5)).coords[0]), np.array(ln.interpolate(min(ln.length, s_ + 1.5)).coords[0])
        d = (b - a) / (np.hypot(*(b - a)) + 1e-9); n = np.array([-d[1], d[0]])
        c = LineString([p - n * 7.2, p + n * 7.2]).intersection(deck.buffer(0.9).buffer(-0.9))
        parts = [q for q in getattr(c, 'geoms', [c]) if q.geom_type == 'LineString' and q.distance(Point(p)) < 0.3]
        if not parts: return None
        q = np.array(parts[0].coords); return dict(x=float(q[:, 0].mean()), z=float(q[:, 1].mean()), w=float(np.hypot(*(q[-1] - q[0]))), dir=(float(d[0]), float(d[1])), ends=[tuple(q[0]), tuple(q[-1])])

    def place(ln, s_, tag):
        for o in sorted(np.arange(-14, 14.1, 2.0), key=abs):
            if not 0.0 <= s_ + o <= ln.length: continue
            c = chord(ln, s_ + o)
            if c is None: continue
            h = float(lev.h(c['x'], c['z'])) - DECK_T
            if blocked.contains(Point(c['x'], c['z'])): return False
            p = Point(ln.interpolate(s_ + o))
            # an existing bent serves this place if its cap reaches under this track within 11 m along it
            if any(LineString(q['ends']).distance(p) < 11.0 and LineString([np.array(q['ends'][0]) + np.array(c['dir']) * k for k in (-11, 11)]).distance(p) < 1.2 + 0.5 * q['w'] and
                   deck.buffer(-0.5).intersection(LineString([(q['x'], q['z']), (p.x, p.y)])).length > 0.9 * Point(q['x'], q['z']).distance(p) for q in sites): return True
            if pier_conflict(c['x'], c['z'], c['w'], c['dir'], h, obs) is None:
                c['tag'] = tag; sites.append(c); notes['moved'] += bool(abs(o) > .5); return True
        c = chord(ln, s_)
        if c is None: return False
        cols = straddle_cols(c['x'], c['z'], c['w'], c['dir'], float(lev.h(c['x'], c['z'])) - DECK_T, obs)
        if cols is None: notes['skipped'] += 1; return False
        c['cols'] = cols; c['tag'] = tag; sites.append(c); notes['straddle'] += 1; return True
    for x, z in WEST_SEEN:
        near = [l for l in lines if l.distance(Point(x, z)) < 9.0]
        for l in near: place(l, l.project(Point(x, z)), 'obs')
    for l in lines:
        for e in (0.0, l.length):            # end bents: free ends of the deck
            p = l.interpolate(e)
            if deck.exterior.distance(p) < 0.6 if deck.geom_type == 'Polygon' else any(q.exterior.distance(p) < 0.6 for q in polys(deck)):
                place(l, min(max(e, 2.0), l.length - 2.0) if l.length > 4 else e, 'inf')
        n = max(1, int(math.ceil(l.length / WEST_DX)))
        for k in range(1, n): place(l, l.length * k / n, 'inf')
        if l.length < WEST_DX * 1.5: place(l, l.length / 2, 'inf')
    # the terminus carries its own portal bents (ltp_station)
    q_ = np.array(OSM['1086578540']['pts']); st = Polygon(q_).buffer(9.0, join_style=2)
    sites = [q for q in sites if not st.contains(Point(q['x'], q['z']))]; own = [tuple(p_) for p_ in ((q_[:2] * (1 - k) + np.array([q_[3], q_[2]]) * k)[0] * (1 - j) + (q_[:2] * (1 - k) + np.array([q_[3], q_[2]]) * k)[1] * j for k in (-.3, 1.3) for j in np.linspace(.05, .95, 5))]
    # largest distance along the tracks from any deck point to a bent under it
    span = 0.0
    P = np.array([[q['x'], q['z']] for q in sites] + own); half = np.array([max(q['w'], 5.0) / 2 + 1.0 for q in sites] + [5.0] * len(own))
    for l in lines:
        ss = np.arange(0, l.length, 2.0); X = np.array([l.interpolate(v).coords[0] for v in ss])
        D_ = np.array([(np.hypot(*(P - x).T) < half + 1.5).any() for x in X]); at = np.r_[[0.0] if X[0][0] < WEST_X1 - 12 else [], ss[D_], [l.length] if X[-1][0] < WEST_X1 - 12 else []]
        span = max(span, float(np.diff(at).max()) if len(at) > 1 else 0.0)
    notes['max_span_m'] = round(span, 1); notes['n'] = len(sites)
    return sites, notes


VAULT_REACH = 0.6 + 0.05      # vault eaves 0.6 m beyond its rectangle (posts at 0.3 + 0.15 half width inside that) [model]


def _across(mr, r):
    """the rotated rectangle mr widened by r on both LONG sides (the vault's eaves / posts; the ends are not widened)."""
    cs_ = np.array(mr.exterior.coords)[:4]; e0_, e1_ = cs_[1] - cs_[0], cs_[2] - cs_[1]
    if np.linalg.norm(e0_) < np.linalg.norm(e1_): cs_ = np.roll(cs_, -1, axis=0); e1_ = cs_[2] - cs_[1]
    u_ = e1_ / np.linalg.norm(e1_)
    return Polygon([cs_[0] - u_ * r, cs_[1] - u_ * r, cs_[2] + u_ * r, cs_[3] + u_ * r])
VAULT_HOST_CLEAR = 0.23 + 0.10  # host garage facade: screens / piers 0.15 + 0.08 m proud of the outline, + 0.1 m clear [model]


def station(mb, det, F, key, lev, lod=0, exclude=None):
    """station enclosure / canopy on its SFO Museum polygon: platform = polygon minus the guideway polygon (minus the part
    inside a host building body, `exclude`), at the level."""
    sid, _, tag, note, kind = STATIONS[key]
    if key == 'LTP': return ltp_station(mb, det, F, lev, lod)
    if key in WEST_ST: return west_station(mb, det, F, key, lev, lod)
    P = ST_POLY[key]
    if exclude is not None and not exclude.is_empty:
        rest = [q for q in polys(P.difference(exclude.buffer(0.3, join_style=2))) if q.area > 30.0]
        P = max(rest, key=lambda q: q.area) if rest else P
    plat_w = orient_all(P.difference(RAIL.buffer(0.15, join_style=2)).buffer(0))
    plats = [p for p in polys(plat_w) if p.area > 15.0]
    hz = float(lev.h(P.centroid.x, P.centroid.y))
    # platform slab
    for p in plats:
        Lp = F.poly(p)
        for q in polys(Lp):
            cap(mb, q, hz + 0.02, 'platform', 6.0)
            cap(mb, q, hz - DECK_T, 'guideway', 6.0, down=True)
            for ring in rings_of(q):
                n = len(ring)
                for i in range(n):
                    mb.quad_wall(ring[i], ring[(i + 1) % n], hz - DECK_T, hz + 0.02, hz - DECK_T, hz + 0.02, 'guideway', 0.0, (4.0, 4.0))
    # roof over the whole station polygon (minimum rectangle), single pitch (dom) or curved (canopy); 'vault' (Garage G / BART
    # station, round 1): one white barrel over the platform AND the tracks (NAIP 2024 white roof over both, photo a2) [obs]
    mr = P.minimum_rotated_rectangle
    if kind == 'vault':
        cs_ = np.array(mr.exterior.coords)[:4]; e0_, e1_ = cs_[1] - cs_[0], cs_[2] - cs_[1]
        if np.linalg.norm(e0_) < np.linalg.norm(e1_): cs_ = np.roll(cs_, -1, axis=0); e0_, e1_ = cs_[1] - cs_[0], cs_[2] - cs_[1]
        w_ = e1_ / np.linalg.norm(e1_) * 14.0
        band = Polygon([cs_[0] - w_, cs_[1] - w_, cs_[2] + w_, cs_[3] + w_])        # widened across only (not along the platform)
        mr = unary_union([P, RAIL.intersection(band)]).minimum_rotated_rectangle
        if exclude is not None and not exclude.is_empty:
            # keep the vault off the host garage: pull the long side nearest to it in until there is no overlap.
            # Close-out round 5 (verifier: Garage G spandrels / screen piers through the vault's eave posts and roof, x -1506 ..
            # -1494.5, y 22-25 m): the test covers what the vault puts beyond its rectangle - the 0.6-m eaves and the posts 0.3 m
            # out (0.15 m half width) - against the garage facade's own reach: screens / piers 0.23 m proud, + 0.1 m clear
            ex_ = exclude.buffer(VAULT_HOST_CLEAR, join_style=2)
            for _ in range(60):
                if _across(mr, VAULT_REACH).intersection(ex_).area < 0.01: break
                cs_ = np.array(mr.exterior.coords)[:4]; e0_, e1_ = cs_[1] - cs_[0], cs_[2] - cs_[1]
                if np.linalg.norm(e0_) < np.linalg.norm(e1_): cs_ = np.roll(cs_, -1, axis=0); e1_ = cs_[2] - cs_[1]
                u_ = e1_ / np.linalg.norm(e1_)
                side0 = Polygon([cs_[0] - u_ * VAULT_REACH, cs_[1] - u_ * VAULT_REACH, cs_[1] + u_ * 2, cs_[0] + u_ * 2]).intersection(ex_).area
                side1 = Polygon([cs_[3] + u_ * VAULT_REACH, cs_[2] + u_ * VAULT_REACH, cs_[2] - u_ * 2, cs_[3] - u_ * 2]).intersection(ex_).area
                if side0 >= side1: cs_[0] = cs_[0] + u_ * 0.25; cs_[1] = cs_[1] + u_ * 0.25
                else: cs_[2] = cs_[2] - u_ * 0.25; cs_[3] = cs_[3] - u_ * 0.25
                mr = Polygon(cs_)
    cs = np.array(mr.exterior.coords)[:4]
    e0, e1 = cs[1] - cs[0], cs[2] - cs[1]
    if np.linalg.norm(e0) < np.linalg.norm(e1):
        cs = np.roll(cs, -1, axis=0); e0, e1 = cs[1] - cs[0], cs[2] - cs[1]
    Lr, Wr = float(np.linalg.norm(e0)), float(np.linalg.norm(e1))
    ua, ub = e0 / Lr, e1 / Wr
    c0 = cs[0]
    if key == 'RCC':
        # the station polygon includes the stair-tower lobe; the canopy starts behind the tower (photo l5: open sky and the exit
        # cabin beside the tower, the curved roof beyond it) [obs l5, low]: trim the roof rectangle at the tower's far side + 0.6 m
        tu = float((np.array(RCC_TOWER['world']) - c0) @ ua); rt = RCC_TOWER['D'] / 2 + 0.6
        if tu < Lr / 2:
            cut_ = min(tu + rt, Lr - 6.0); c0 = c0 + ua * cut_; Lr -= cut_
        else:
            Lr = max(tu - rt, 6.0)
        # ... and across: nothing west of the tower at canopy height (l5: sky right of the tower; the canopy's west part is hidden
        # behind it) -> the canopy ends at the tower's centre line on the tower side
        tv = float((np.array(RCC_TOWER['world']) - c0) @ ub)
        if 0.0 < tv < Wr / 2:
            c0 = c0 + ub * tv; Wr -= tv
        elif Wr / 2 <= tv < Wr:
            Wr = tv
    loc = lambda u, v: F.L(*(c0 + ua * u + ub * v))
    zr0 = hz + ENCL_H
    if kind in ('vault', 'barrel'):
        # 'barrel' (review r2, finding 4): the T1 / T2 / T3 stations on the central garage carry white barrel roofs in NAIP 2024
        # (long rounded white roofs with a bright crown line) [obs NAIP], not flat boxes - same section as the Garage G vault
        # barrel vault across the station: eaves at the enclosure top, rise W / 8 [inf], 8 facets, 0.35-m roof, soffit; glazed
        # enclosure walls on the platform outline up to the vault soffit [obs a2: glazing under the white roof]
        nseg = 8; rise = Wr / 8.0
        vv = np.linspace(-0.6, Wr + 0.6, nseg + 1)
        zc = lambda v: zr0 + rise * math.sin(math.pi * min(max((v + 0.6) / (Wr + 1.2), 0), 1))
        for j in range(nseg):
            v0, v1 = vv[j], vv[j + 1]
            q = [(*loc(-0.6, v0), zc(v0) + 0.35), (*loc(Lr + 0.6, v0), zc(v0) + 0.35), (*loc(Lr + 0.6, v1), zc(v1) + 0.35), (*loc(-0.6, v1), zc(v1) + 0.35)]
            mb.face_dir(q, 'vault_roof', [(0, v0 / 3), (Lr / 6, v0 / 3), (Lr / 6, v1 / 3), (0, v1 / 3)], (0, 0, 1), smooth=True, grp=('vault', key))
            qd = [(*loc(-0.6, v0), zc(v0)), (*loc(-0.6, v1), zc(v1)), (*loc(Lr + 0.6, v1), zc(v1)), (*loc(Lr + 0.6, v0), zc(v0))]
            mb.face_dir(qd, 'station_soffit', [(0, v0 / 3), (0, v1 / 3), (Lr / 6, v1 / 3), (Lr / 6, v0 / 3)], (0, 0, -1))
        cu = np.array(loc(Lr / 2, Wr / 2))
        for u in (-0.6, Lr + 0.6):
            for j in range(nseg):
                v0, v1 = vv[j], vv[j + 1]
                a0, a1 = loc(u, v0), loc(u, v1)
                f = [(a0[0], a0[1], zc(v0)), (a1[0], a1[1], zc(v1)), (a1[0], a1[1], zc(v1) + 0.35), (a0[0], a0[1], zc(v0) + 0.35)]
                out = np.array(a0) - cu
                mb.face_dir(f, 'vault_roof', [(0, 0), (1, 0), (1, 0.05), (0, 0.05)], (out[0], out[1], 0))
                # gable glazing under the vault ends (above the enclosure / track clearance)
                g = [(a0[0], a0[1], zr0), (a1[0], a1[1], zr0), (a1[0], a1[1], zc(v1)), (a0[0], a0[1], zc(v0))]
                mb.face_dir(g, 'station_glass', [(0, 0), (1, 0), (1, 0.3), (0, 0.3)], (out[0], out[1], 0))
        for v in (vv[0], vv[-1]):
            a0, a1 = loc(-0.6, v), loc(Lr + 0.6, v)
            f = [(a0[0], a0[1], zc(v)), (a1[0], a1[1], zc(v)), (a1[0], a1[1], zc(v) + 0.35), (a0[0], a0[1], zc(v) + 0.35)]
            out = np.array(loc(Lr / 2, v)) - cu
            mb.face_dir(f, 'vault_roof', [(0, 0), (1, 0), (1, 0.05), (0, 0.05)], (out[0], out[1], 0))
        for p in plats:
            for q in polys(F.poly(p)):
                for ring in rings_of(q):
                    n = len(ring); s = 0.0
                    for i in range(n):
                        a, b = ring[i], ring[(i + 1) % n]
                        L = math.hypot(b[0] - a[0], b[1] - a[1])
                        if L < 0.5: continue
                        mb.face([(a[0], a[1], hz + 0.02), (b[0], b[1], hz + 0.02), (b[0], b[1], zr0), (a[0], a[1], zr0)], 'station_glass',
                                [(s / 3.0, 0), ((s + L) / 3.0, 0), ((s + L) / 3.0, (zr0 - hz) / 3.0), (s / 3.0, 0)])
                        s += L
        if det is not None:
            # vault ribs / posts along both long eaves every 6 m (LOD0 / LOD1)
            for v in (-0.3, Wr + 0.3):
                for u in np.arange(1.5, Lr - 1.0, 6.0):
                    c = loc(u, v)
                    boxm(det, c, (1, 0), 0.3, 0.3, (hz + 0.02, zr0), 'steel', (2.0, 2.0))
        return dict(key=key, sid=sid, level=round(hz, 2), tag=tag, note=note, kind=kind, roof=round(zr0, 2), crown=round(zr0 + rise + 0.35, 2),
                    L=round(Lr, 1), W=round(Wr, 1), rect=[[round(float(x), 2) for x in c0 + ua * u + ub * v] for u, v in ((0, 0), (Lr, 0), (Lr, Wr), (0, Wr))])
    if kind == 'dom':
        # single-pitch roof: ENCL_H at one long side, + 0.8 m at the other [obs photo shape; heights unk]
        zr = lambda v: zr0 + 0.8 * v / Wr
        pts = [(0, -0.6), (Lr, -0.6), (Lr, Wr + 0.6), (0, Wr + 0.6)]
        top = [(*loc(u, v), zr(v) + 0.35) for u, v in pts]; bot = [(*loc(u, v), zr(v)) for u, v in pts]
        mb.face(top, 'station_roof', [(u / 6.0, v / 6.0) for u, v in pts])
        mb.face(bot[::-1], 'station_soffit', [(u / 6.0, v / 6.0) for u, v in pts[::-1]])
        for i in range(4):
            a, b = pts[i], pts[(i + 1) % 4]
            mb.face([bot[i], bot[(i + 1) % 4], top[(i + 1) % 4], top[i]], 'station_roof', [(0, 0), (1, 0), (1, 0.05), (0, 0.05)])
        # glazed walls along the platform outline (enclosure) up to the roof soffit
        for p in plats:
            for q in polys(F.poly(p)):
                for ring in rings_of(q):
                    n = len(ring); s = 0.0
                    for i in range(n):
                        a, b = ring[i], ring[(i + 1) % n]
                        L = math.hypot(b[0] - a[0], b[1] - a[1])
                        if L < 0.5: continue
                        za = zr(_v_of(F, a, c0, ub)) ; zb = zr(_v_of(F, b, c0, ub))
                        mb.face([(a[0], a[1], hz + 0.02), (b[0], b[1], hz + 0.02), (b[0], b[1], zb), (a[0], a[1], za)], 'station_glass',
                                [(s / 3.0, 0), ((s + L) / 3.0, 0), ((s + L) / 3.0, (zb - hz) / 3.0), (s / 3.0, (za - hz) / 3.0)])
                        s += L
        # posts every 6 m along both long sides (outside the platform faces, under the roof edge) + X-bracing (LOD0)
        if det is not None:
            for v in (-0.3, Wr + 0.3):
                for u in np.arange(1.5, Lr - 1.0, 6.0):
                    c = loc(u, v)
                    boxm(det, c, (1, 0), 0.25, 0.25, (hz + 0.02, zr(v) - 0.01), 'steel', (2.0, 2.0))
                if lod == 0:
                    for u in np.arange(1.5, Lr - 7.0, 12.0):
                        a = loc(u, v); b = loc(u + 6.0, v)
                        tube(det, [(a[0], a[1], hz + 0.3), (b[0], b[1], zr(v) - 0.2)], 0.06, 4, 'steel')
                        tube(det, [(b[0], b[1], hz + 0.3), (a[0], a[1], zr(v) - 0.2)], 0.06, 4, 'steel')
    else:
        # curved metal canopy across the station (5 facets), 3.6 m at the eaves, 4.6 m at the crown [obs l5 shape; heights inf]
        nseg = 6
        vv = np.linspace(-0.8, Wr + 0.8, nseg + 1)
        zc = lambda v: hz + 3.6 + 1.0 * math.sin(math.pi * min(max((v + 0.8) / (Wr + 1.6), 0), 1))
        for j in range(nseg):
            v0, v1 = vv[j], vv[j + 1]
            q = [(*loc(0, v0), zc(v0) + 0.25), (*loc(Lr, v0), zc(v0) + 0.25), (*loc(Lr, v1), zc(v1) + 0.25), (*loc(0, v1), zc(v1) + 0.25)]
            mb.face(q, 'station_roof', [(0, v0 / 3), (Lr / 6, v0 / 3), (Lr / 6, v1 / 3), (0, v1 / 3)])
            qd = [(*loc(0, v0), zc(v0)), (*loc(0, v1), zc(v1)), (*loc(Lr, v1), zc(v1)), (*loc(Lr, v0), zc(v0))]
            mb.face(qd, 'station_soffit', [(0, v0 / 3), (0, v1 / 3), (Lr / 6, v1 / 3), (Lr / 6, v0 / 3)])
        for u, sg in ((0.0, -1), (Lr, 1)):
            for j in range(nseg):
                v0, v1 = vv[j], vv[j + 1]
                a0, a1 = loc(u, v0), loc(u, v1)
                f = [(a0[0], a0[1], zc(v0)), (a1[0], a1[1], zc(v1)), (a1[0], a1[1], zc(v1) + 0.25), (a0[0], a0[1], zc(v0) + 0.25)]
                mb.face(f if sg < 0 else f[::-1], 'station_roof', [(0, 0), (1, 0), (1, 0.05), (0, 0.05)])
        for v in (vv[0], vv[-1]):
            a0, a1 = loc(0, v), loc(Lr, v)
            f = [(a0[0], a0[1], zc(v)), (a1[0], a1[1], zc(v)), (a1[0], a1[1], zc(v) + 0.25), (a0[0], a0[1], zc(v) + 0.25)]
            mb.face(f if v > 0 else f[::-1], 'station_roof', [(0, 0), (1, 0), (1, 0.05), (0, 0.05)])
        if det is not None:
            for p in plats:
                cpl = p.centroid
                for u in np.arange(3.0, Lr - 2.0, 8.0):
                    a = c0 + ua * u + ub * (Wr / 2)
                    # posts on the platform under the crown line
                    q = shapely.points(*a)
                    if not p.buffer(0.5).contains(q): continue
                    cl = F.L(*a)
                    boxm(det, cl, (1, 0), 0.3, 0.3, (hz + 0.02, zc(Wr / 2) - 0.02), 'steel', (2, 2))
                # platform-door cabins (glazed boxes 2.4 x 1.6 x 2.6 m) every 12 m along the platform's long axis [obs l5]
                if lod == 0:
                    for u in np.arange(6.0, Lr - 4.0, 12.0):
                        a = c0 + ua * u + ub * (Wr / 2)
                        pp = shapely.points(*a)
                        nearest = shapely.ops.nearest_points(p.exterior, Point(*a))[0] if p.contains(pp) else None
                        if nearest is None: continue
                        cl = F.L(nearest.x, nearest.y)
                        boxm(det, cl, (ua[0], -ua[1]), 2.4, 1.6, (hz + 0.02, hz + 2.6), 'station_glass', (3.0, 3.0), top_mat='station_roof')
    return dict(key=key, sid=sid, level=round(hz, 2), tag=tag, note=note, kind=kind, roof=round(zr0, 2), L=round(Lr, 1), W=round(Wr, 1))


# ------------------------------------------------------------------------------------------------ stations west of the terminals (v2)
def _slab(mb, F, poly_w, z0, z1, side, top, bottom, tile=(4.0, 4.0)):
    """closed prism on a world polygon."""
    from landside_mesh import prism
    for q in polys(F.poly(orient_all(poly_w))): prism(mb, q, z0, z1, side, top, bottom, tile, 6.0)


def _rect(c, u, s0, s1, v0, v1):
    """world rectangle in the axis frame (c origin, u along, n = left normal in (x, z))."""
    c, u = np.asarray(c, float), np.asarray(u, float); n = np.array([-u[1], u[0]])
    return Polygon([tuple(c + u * a + n * b) for a, b in ((s0, v0), (s1, v0), (s1, v1), (s0, v1))])


def _glass_run(mb, det, F, a, b, z0, z1, lod, post=6.0, mat='station_glass'):
    """glazed wall from world a to b (seen from both sides) with steel posts, sill and head rail."""
    a, b = np.asarray(a, float), np.asarray(b, float); L = float(np.hypot(*(b - a)))
    if L < 0.3: return
    A, B = F.L(*a), F.L(*b)
    for P, Q in ((A, B), (B, A)):
        mb.face([(P[0], P[1], z0), (Q[0], Q[1], z0), (Q[0], Q[1], z1), (P[0], P[1], z1)], mat, [(0, 0), (L / 3, 0), (L / 3, (z1 - z0) / 3), (0, (z1 - z0) / 3)])
    if det is None: return
    d = (b - a) / L; dl = (d[0], -d[1])
    for s_ in np.arange(0.0, L + 0.01, L / max(1, round(L / post))):
        boxm(det, F.L(*(a + d * s_)), dl, 0.22, 0.22, (z0, z1), 'steel', (2.0, 2.0))
    if lod == 0:
        m = F.L(*(0.5 * (a + b)))
        for z in (z0 + 0.02, z0 + 1.05, z1 - 0.18): boxm(det, m, dl, L, 0.12, (z, z + 0.16), 'steel', (2.0, 2.0), bottom=True)


def _roof_curve(mb, F, c, u, L, W, eaves, crown, th=0.3, nseg=6):
    """closed curved canopy roof (sine section across, constant along u): c = start of the axis, height of the TOP surface."""
    c, u = np.asarray(c, float), np.asarray(u, float); n = np.array([-u[1], u[0]])
    vv = np.linspace(-W / 2, W / 2, nseg + 1); z = lambda v: eaves + (crown - eaves) * math.cos(math.pi * v / W)
    pt = lambda s_, v, dz: (*F.L(*(c + u * s_ + n * v)), z(v) + dz)
    for i in range(nseg):
        a, b = vv[i], vv[i + 1]
        mb.face_dir([pt(0, a, 0), pt(L, a, 0), pt(L, b, 0), pt(0, b, 0)], 'vault_roof', [(0, a / 3), (L / 6, a / 3), (L / 6, b / 3), (0, b / 3)], (0, 0, 1), smooth=True, grp=('wroof', float(c[0])))
        mb.face_dir([pt(0, a, -th), pt(L, a, -th), pt(L, b, -th), pt(0, b, -th)], 'station_soffit', [(0, a / 3), (L / 6, a / 3), (L / 6, b / 3), (0, b / 3)], (0, 0, -1))
        for s_, sg in ((0.0, -1), (L, 1)):
            mb.face_dir([pt(s_, a, -th), pt(s_, b, -th), pt(s_, b, 0), pt(s_, a, 0)], 'station_roof', [(0, 0), (1, 0), (1, .1), (0, .1)], (sg * u[0], -sg * u[1], 0))
    for v, sg in ((vv[0], -1), (vv[-1], 1)):
        mb.face_dir([pt(0, v, -th), pt(L, v, -th), pt(L, v, 0), pt(0, v, 0)], 'station_roof', [(0, 0), (L / 6, 0), (L / 6, .1), (0, .1)], (sg * n[0], -sg * n[1], 0))


def flight(mb, F, a, b, za, zb, w, th=0.35, wall=1.05):
    """straight stair / ramp slab from world a (height za) to b (zb), width w, solid side parapets [obs lidar run; section inf]."""
    a, b = np.asarray(a, float), np.asarray(b, float); u = (b - a) / np.hypot(*(b - a)); n = np.array([-u[1], u[0]])
    def bar(v0, v1, lo, hi, mat):
        q = [(*F.L(*(p + n * v)), z + dz) for dz in (lo, hi) for p, z in ((a, za), (b, zb)) for v in (v0, v1)]      # lo: a0 a1 b0 b1, hi: ...
        uv = [(0, 0), (1, 0), (1, 1), (0, 1)]; un, nn = (u[0], -u[1], 0), (n[0], -n[1], 0)
        for idx, w_ in (((0, 1, 3, 2), (0, 0, -1)), ((4, 5, 7, 6), (0, 0, 1)), ((0, 2, 6, 4), tuple(-np.array(nn))), ((1, 3, 7, 5), nn), ((0, 1, 5, 4), tuple(-np.array(un))), ((2, 3, 7, 6), un)):
            mb.face_dir([q[i] for i in idx], mat, uv, w_)
    bar(-w / 2, w / 2, -th, 0.0, 'guideway'); bar(-w / 2 - 0.12, -w / 2, -th, wall, 'guideway'); bar(w / 2, w / 2 + 0.12, -th, wall, 'guideway')


OSM_PLAT = {'RCC': '700618559', 'WFR_IN': '700740486', 'WFR_OUT': '700740487', 'LTP': '1086578540'}
# stair runs seen in the lidar beside the West Field Road platforms: (from, to, height above grade at both ends, width) [obs plan, heights +-0.5 m]
WFR_STAIR = {'WFR_IN': ((-2123.6, -286.6), (-2118.6, -263.0), 9.55, 0.4, 2.4), 'WFR_OUT': ((-2116.6, -337.9), (-2096.6, -343.2), 9.55, 0.4, 2.4)}


EDGE = 1.5            # platform edge from the track centre (car half width ~1.4 m) [inf]


def plat_poly(key):
    """platform slab west of the terminals: the OSM platform taken to EDGE from the tracks beside it (the slab stands in the trough)."""
    trk = unary_union(list(track_lines().values()))
    P = Polygon(OSM[OSM_PLAT[key]]['pts']).buffer(1.2, join_style=2).difference(trk.buffer(EDGE)).buffer(0)
    P = max(polys(P), key=lambda q: q.area)
    out = Polygon(OSM[OSM_PLAT[key]]['pts']).buffer(1.2, join_style=2).difference(trk.buffer(EDGE + 1.6))      # sides without a track: as mapped
    return P.difference(out.difference(Polygon(OSM[OSM_PLAT[key]]['pts']).buffer(0.02))).buffer(-0.2).buffer(0.2, join_style=2)


def west_station(mb, det, F, key, lev, lod=0):
    """RCC / West Field Road stations: platform on the OSM platform outline, curved canopy and round stair tower measured in the
    lidar (landside_lidar_obs.json stations), glazed platform walls [obs l5 for the RCC; WFR inf]."""
    O = OBS['stations'][key]; r = np.array(O['rect']); u = r[1] - r[0]; L = float(np.hypot(*u)); u = u / L; n = np.array([-u[1], u[0]]); W = float(np.hypot(*(r[3] - r[0])))
    c0 = 0.5 * (r[0] + r[3]); ctr = r.mean(0)
    P = max(polys(plat_poly(key)), key=lambda q: q.area)
    hd = float(lev.h(*ctr)); hz = hd + PLAT_DH
    _slab(mb, F, P, hd - DECK_T, hz, 'guideway', 'platform', 'guideway')
    # canopy, its posts and the glazed walls on both long sides of the platform
    _roof_curve(mb, F, c0, u, L, W, O['eaves'], O['crown'], nseg=6 if lod < 2 else 4)
    pr = np.array(P.minimum_rotated_rectangle.exterior.coords)[:4]; v = (pr - c0) @ n; s_ = (pr - c0) @ u
    v0, v1 = max(v.min() + 0.25, -W / 2 + .3), min(v.max() - 0.25, W / 2 - .3); s0, s1 = max(s_.min() + 0.3, 0.3), min(s_.max() - 0.3, L - 0.3)
    zh = min(O['eaves'] - 0.3, hz + 3.1)
    for v_ in (v0, v1): _glass_run(mb, det, F, c0 + u * s0 + n * v_, c0 + u * s1 + n * v_, hz, zh, lod)
    if det is not None:
        for a in np.arange(s0 + 3.0, s1 - 2.0, 7.5):
            for v_ in ((v0 + v1) / 2,):
                boxm(det, F.L(*(c0 + u * a + n * v_)), (u[0], -u[1]), 0.3, 0.3, (hz, O['crown'] - 0.25), 'steel', (2.0, 2.0))
    # columns under the platform [inf: 15 m]
    for a in np.arange(s0 + 4.0, s1 - 2.0, 15.0):
        q = F.L(*(c0 + u * a + n * (v0 + v1) / 2))
        tube(mb, [(q[0], q[1], 0.0), (q[0], q[1], hd - DECK_T + 0.05)], 0.6, 10 if lod == 0 else 6, 'guideway', tile=3.0)
    tw = [t for t in O['towers'] if P.distance(Point(t['centre'])) < 9.0]
    info = dict(key=key, sid=STATIONS[key][0], level=round(hz, 2), deck=round(hd, 2), tag='obs', note=STATIONS[key][3], kind='canopy', roof=round(O['eaves'], 2), crown=O['crown'], L=round(L, 1), W=round(W, 1))
    if key == 'RCC': return info
    for t in tw[:1]:
        T = dict(D=4.6, top=t['h'][4], rake=2.0, high_bearing=353.0, world=list(t['centre']))
        rcc_tower(mb, F, lod, T); info['tower'] = [round(v, 2) for v in t['centre']] + [t['h'][4]]
        # landing between platform end and tower
        from shapely.ops import nearest_points
        a = np.array(nearest_points(P, Point(t['centre']))[0].coords[0]); b = np.array(t['centre']); d = b - a; Ld = float(np.hypot(*d)); d /= Ld + 1e-9
        if Ld > 2.4: _slab(mb, F, _rect(a, d, -0.2, Ld - 2.2, -1.3, 1.3).difference(RAIL.buffer(0.05)), hz - 0.4, hz, 'guideway', 'platform', 'guideway')
    a, b, za, zb, w_ = WFR_STAIR[key]; flight(mb, F, a, b, hz, zb, w_)
    return info


def ltp_station(mb, det, F, lev, lod=0):
    """Long-Term Parking terminus (v2): every level from the lidar cross-section (landside_lidar_obs.json stations.LTP), the plan from
    OSM 663272148 (building), 1086578540 (platform) and the four corner columns 1443984242..245. Island platform between the two
    track decks, glazed walls with platform doors, flat main roof with a clerestory and a row of skylights, low eaves over the
    trains, lobby north of the platform and the glazed link to Garage 2; portal bents under tracks and platform [inf]."""
    O = OBS['stations']['LTP']; q = np.array(OSM['1086578540']['pts'])[:4]        # NW, SW(outh), SE, NE corners
    u = q[1] - q[0]; L = float(np.hypot(*u)); u = u / L; c0 = 0.5 * (q[0] + q[3]); n = np.array([-u[1], u[0]]); hw = 0.5 * abs(float((q[3] - q[0]) @ n))
    B = Polygon(OSM['663272148']['pts']); hall = _rect(c0, u, -60, L + 5, -hw - 1.5, hw + 1.5).intersection(B); link = B.difference(_rect(c0, u, -80, L + 5, -hw - 0.05, hw + 0.05))
    import landside_geom as LG
    link = link.difference(LG.sfom_union('Long-Term Parking Garage 2').buffer(0.20, join_style=2))      # the link ends at the garage facade (expansion joint)
    link = max(polys(link), key=lambda p: p.area); ss = (np.array(hall.exterior.coords) - c0) @ u; sN = float(ss.min())           # north end of the lobby (negative)
    deck = O['deck']; zp = O['platform']; zl = O['link_floor']; roof = O['roof']; eav = O['eaves']; R = lambda a, b, c, d: _rect(c0, u, a, b, c, d)
    g = 'guideway'
    # platform and lobby floor slabs (between the decks), closed below
    trk = unary_union(list(track_lines().values()))
    ve = min(LineString([c0 + u * 5 + n * sg * hw, c0 + u * (L - 5) + n * sg * hw]).distance(trk) for sg in (-1, 1)) - EDGE       # platform edge beyond the roof line
    ve = float(np.clip(ve, 0.0, 1.4)); hp = hw + ve
    _slab(mb, F, R(0.0, L, -hp, hp).difference(trk.buffer(EDGE - 0.02)), deck - DECK_T, zp, g, 'platform', g)
    _slab(mb, F, R(sN, 0.0, -hw, hw), zl - 0.9, zl, g, 'platform', g)
    # main roof: slab with a raised edge; clerestory; low eaves over the platform edges
    zr0 = roof - 0.55
    _slab(mb, F, R(sN - 0.3, L + 0.3, -hw - 0.1, hw + 0.1), zr0, roof, 'station_roof', 'vault_roof', 'station_soffit')
    for a, b, c, d in ((sN - 0.3, L + 0.3, -hw - 0.1, -hw + 0.25), (sN - 0.3, L + 0.3, hw - 0.25, hw + 0.1), (sN - 0.3, sN + 0.05, -hw + .25, hw - .25), (L - 0.05, L + 0.3, -hw + .25, hw - .25)):
        _slab(mb, F, R(a, b, c, d), roof - 0.02, O['roof_edge'], 'station_roof', 'station_roof', None)
    for sg in (-1, 1):
        a, b = sorted((sg * (hw - 0.3), sg * (hw + 2.1)))
        _slab(mb, F, R(0.0, L, a, b), eav - 0.28, eav, 'station_roof', 'vault_roof', 'station_soffit')
        p0, p1 = c0 + n * sg * (hw - 0.35), c0 + u * L + n * sg * (hw - 0.35)
        _glass_run(mb, None, F, p0, p1, eav, zr0, lod)                         # clerestory
        w0, w1 = c0 + n * sg * (hp - 0.3), c0 + u * L + n * sg * (hp - 0.3)
        _glass_run(mb, det, F, w0, w1, zp, eav - 0.28, lod)                    # platform wall with the doors
        l0 = c0 + u * (sN + .3) + n * sg * (hw - 0.35)
        _glass_run(mb, det, F, l0, p0, zl, zr0, lod)
        if det is not None and lod == 0:
            for a in np.arange(5.0, L - 3.0, 6.5):                               # platform-door frames
                boxm(det, F.L(*(c0 + u * a + n * sg * (hp - 0.3))), (u[0], -u[1]), 2.4, 0.28, (zp, zp + 2.35), 'metal_dark', (2.0, 2.0))
    for a, z in ((sN + 0.3, zl), (L - 0.3, zp)): _glass_run(mb, det, F, c0 + u * a - n * (hw - 0.35), c0 + u * a + n * (hw - 0.35), z, zr0, lod, post=3.0)
    # skylight boxes along the centre line (12 in the lidar, 5.45 m apart)
    for a in np.linspace(3.2, L - 2.2, 12): _slab(mb, F, R(a - 1.1, a + 1.1, -1.15, 1.15), roof - 0.02, O['skylight'], 'station_roof', 'station_glass', None)
    # link to Garage 2: floor, roof, glazed sides
    k = np.array(link.minimum_rotated_rectangle.exterior.coords)[:4]; e = k[1] - k[0], k[2] - k[1]
    if np.hypot(*e[0]) < np.hypot(*e[1]): k = np.roll(k, -1, axis=0)
    _slab(mb, F, link, zl - 0.7, zl, g, 'platform', g); _slab(mb, F, link.buffer(0.15, join_style=2), O['link_roof'] - 0.3, O['link_roof'], 'station_roof', 'vault_roof', 'station_soffit')
    ce = np.array(link.centroid.coords[0])
    for a, b in ((k[0], k[1]), (k[3], k[2])):
        o = 0.5 * (a + b) - ce; o = o / np.hypot(*o) * 0.2; _glass_run(mb, det, F, a - o, b - o, zl, O['link_roof'] - 0.3, lod, post=3.0)
    q_ = F.L(*(ce + (k[0] - k[1]) / np.hypot(*(k[0] - k[1])) * 1.0)); tube(mb, [(q_[0], q_[1], 0.0), (q_[0], q_[1], zl - 0.65)], 0.6, 10 if lod == 0 else 6, g, tile=3.0)
    # the four corner columns (OSM, 1.1 m square) from the ground to the roof [obs plan, height = roof soffit]
    for i in range(1443984242, 1443984246): _slab(mb, F, Polygon(OSM[str(i)]['pts']), 0.0, zr0, g, None, None)
    # portal bents under tracks + platform [inf: about 16 m apart; two round columns D 1.5 m under the deck edges]
    zc = deck - DECK_T; nb = 5; bents = []
    for a in np.linspace(3.0, L - 3.0, nb):
        _slab(mb, F, R(a - 0.9, a + 0.9, -hw - 4.6, hw + 4.6), zc - CAP_D, zc + 0.02, g, None, g)
        for v in (-hw - 0.5, hw + 0.5):
            p = F.L(*(c0 + u * a + n * v)); tube(mb, [(p[0], p[1], 0.0), (p[0], p[1], zc - CAP_D + 0.05)], 0.75, 12 if lod == 0 else 6, g, tile=3.0); bents.append([round(float(w), 2) for w in c0 + u * a + n * v])
    # end of track: buffer stops at both deck ends
    for i, end in (('1086806518', 0), ('1090178809', 1)):
        t = np.array(OSM[i]['pts']); e_, f_ = (t[0], t[1]) if end == 0 else (t[-1], t[-2]); d = (f_ - e_) / np.hypot(*(f_ - e_)); m = e_ + d * 1.4
        zt = float(lev.h(*m)); boxm(mb, F.L(*m), (d[0], -d[1]), 0.5, 2.4, (zt, zt + 1.35), 'steel', (2.0, 2.0)); boxm(mb, F.L(*(m + d * 0.9)), (d[0], -d[1]), 1.4, 0.5, (zt, zt + 0.95), 'metal_dark', (2.0, 2.0))
    return dict(key='LTP', sid=1730051431, level=zp, deck=deck, tag='obs', note=STATIONS['LTP'][3], kind='ltp', roof=roof, crown=O['skylight'], L=round(L - sN, 1), W=round(2 * hw, 1), bents=bents)


def _v_of(F, p_local, c0, ub):
    w = np.array(F.W(*p_local)) - c0
    return float(np.dot(w, ub))


def rcc_tower(mb, F, lod=0, T=None):
    """RCC station stair / elevator tower: free-standing cylinder of perforated metal (D 4.7 [obs SFO Museum polygon lobe]) to the
    DOF TANK 60 ft [pub; identity inf], its top cut by a raked plane (RCC_TOWER rake / high_bearing, fitted to photo l5), a
    see-through doubleSided expanded-mesh skin (alpha-blended 'perf_tower', review r2), frame rings and posts, and inside a dark
    stair core with switch-back flights and landings every 3 m [obs l5: the stair seen through the mesh; layout inf] -
    BL-02 E / BL-03 row 3."""
    T = T or RCC_TOWER
    c = F.L(*T['world'])
    n = 28 if lod == 0 else (14 if lod == 1 else 10)
    r, top, rake = T['D'] / 2, T['top'], T['rake']
    th_hi = math.radians(90.0 - T['high_bearing'])          # bearing -> local XY angle (X east, Y north)
    ztop = lambda t: top - rake * (1 - math.cos(t - th_hi)) / 2
    ang = np.linspace(0, 2 * math.pi, n + 1)
    g = ('rcc_tower', lod, round(float(c[0]), 1))
    for i in range(n):
        t0, t1 = ang[i], ang[i + 1]
        a = (c[0] + r * math.cos(t0), c[1] + r * math.sin(t0)); b = (c[0] + r * math.cos(t1), c[1] + r * math.sin(t1))
        u0, u1 = r * t0 / 3.0, r * t1 / 3.0
        mb.face([(a[0], a[1], 0.0), (b[0], b[1], 0.0), (b[0], b[1], ztop(t1)), (a[0], a[1], ztop(t0))], 'perf_tower',
                [(u0, 0), (u1, 0), (u1, ztop(t1) / 3.0), (u0, ztop(t0) / 3.0)], True, g)
        if lod < 2:
            # frame rings every 3 m + the raked top ring (slightly proud, steel)
            for zr in list(np.arange(3.0, top - rake - 0.5, 3.0)):
                a2 = (c[0] + (r + 0.06) * math.cos(t0), c[1] + (r + 0.06) * math.sin(t0)); b2 = (c[0] + (r + 0.06) * math.cos(t1), c[1] + (r + 0.06) * math.sin(t1))
                mb.face([(a2[0], a2[1], zr), (b2[0], b2[1], zr), (b2[0], b2[1], zr + 0.15), (a2[0], a2[1], zr + 0.15)], 'steel', [(0, 0), (1, 0), (1, 0.05), (0, 0.05)])
            a2 = (c[0] + (r + 0.06) * math.cos(t0), c[1] + (r + 0.06) * math.sin(t0)); b2 = (c[0] + (r + 0.06) * math.cos(t1), c[1] + (r + 0.06) * math.sin(t1))
            mb.face([(a2[0], a2[1], ztop(t0) - 0.2), (b2[0], b2[1], ztop(t1) - 0.2), (b2[0], b2[1], ztop(t1)), (a2[0], a2[1], ztop(t0))], 'steel',
                    [(0, 0), (1, 0), (1, 0.05), (0, 0.05)])
    # landing roof inside, below the lowest point of the rake (dark, seen through the open top)
    zl = top - rake - 0.6
    mb.face([(c[0] + (r - 0.05) * math.cos(t), c[1] + (r - 0.05) * math.sin(t), zl) for t in ang[:-1]], 'soffit', [(0.5, 0.5)] * n)
    if lod < 2:
        # r2: what the mesh shows inside (l5): a dark core (lift / stair well, 1.6 m square) and switch-back flights with landings
        # every 3 m, galvanised [obs l5; sizes inf]; posts between the frame rings every 1/8 turn
        boxm(mb, c, (1, 0), 1.6, 1.6, (0.0, zl), 'metal_dark', (2.0, 2.0), top=False)
        for zf in np.arange(0.0, zl - 0.1, 3.0):
            for side in (0, 1):
                ya, yb = (-1.6, 1.6) if side == 0 else (1.6, -1.6)
                xo = 1.2 if side == 0 else -1.2
                z0f, z1f = zf + 1.5 * side, zf + 1.5 * (side + 1)
                if z1f > zl: continue
                q = [(c[0] + xo - 0.4, c[1] + ya, z0f), (c[0] + xo + 0.4, c[1] + ya, z0f), (c[0] + xo + 0.4, c[1] + yb, z1f), (c[0] + xo - 0.4, c[1] + yb, z1f)]
                mb.face(q, 'handrail', [(0, 0), (1, 0), (1, 1), (0, 1)])
            mb.face([(c[0] - 1.1, c[1] + 0.8, zf + 1.5), (c[0] + 1.1, c[1] + 0.8, zf + 1.5), (c[0] + 1.1, c[1] + 2.0, zf + 1.5), (c[0] - 1.1, c[1] + 2.0, zf + 1.5)],
                    'handrail', [(0, 0), (1, 0), (1, 1), (0, 1)])
        for t in np.linspace(0, 2 * math.pi, 9)[:-1]:
            p_ = (c[0] + (r + 0.05) * math.cos(t), c[1] + (r + 0.05) * math.sin(t))
            boxm(mb, p_, (math.cos(t), math.sin(t)), 0.10, 0.18, (0.0, ztop(t) - 0.1), 'steel', (1.0, 1.0))


# ------------------------------------------------------------------------------------------------ assembly
def build(clip_world, building_outlines, Bldg, Part, dim, station_exclude=None, walks_world=None):
    """-> (list of Bldg tiles, info). clip_world: polygons where the guideway is NOT built (held by another asset / inside a
    building body); building_outlines: polygons where no pier is placed (the guideway is carried by the building);
    walks_world: walkway decks between the tracks (inter_walk, round 1)."""
    region = unary_union([RAIL] + [ST_POLY[k] for k in STATIONS if k not in WEST_ST])
    lev = Levels(region)
    clip = unary_union(clip_world) if clip_world else Polygon()
    rail_b = orient_all(RAIL.difference(clip).buffer(0))
    walks = orient_all(unary_union(walks_world).difference(RAIL.buffer(0.05, join_style=2)).difference(clip).buffer(0)) if walks_world else None
    # skeleton -> pier sites
    sk = skeleton(lev.mask & ~_raster(lev, clip))
    rail_mask = _raster(lev, RAIL)
    sk &= rail_mask
    yy, xx = np.nonzero(sk)
    px = lev.x0 + (xx + 0.5) * RES; pz = lev.z0 + (yy + 0.5) * RES
    rng = np.random.default_rng(7)
    order = rng.permutation(len(px))
    taken = {}
    sites = []
    blocked = unary_union(building_outlines + [clip]).buffer(1.5)
    pts_all = np.c_[px, pz]
    # close-out r3 (buildings-3): the road test (road_obstacles / pier_conflict); rejected sites do not reserve their slot
    rfoot, rtris, rsrc = road_obstacles()
    obs = (shapely.prepared.prep(rfoot), rtris, rtris[:, :, [0, 2]].min(1) if len(rtris) else None, rtris[:, :, [0, 2]].max(1) if len(rtris) else None)
    rejected = dict(column=0, cap=0, straddle=0)
    for i in order:
        gx, gz = int(px[i] // PIER_DX), int(pz[i] // PIER_DX)
        ok = True
        for dx in (-1, 0, 1):
            for dz in (-1, 0, 1):
                for (qx, qz) in taken.get((gx + dx, gz + dz), []):
                    if (qx - px[i]) ** 2 + (qz - pz[i]) ** 2 < (PIER_DX * 0.93) ** 2: ok = False; break
                if not ok: break
            if not ok: break
        if not ok: continue
        if blocked.contains(Point(px[i], pz[i])):
            taken.setdefault((gx, gz), []).append((px[i], pz[i])); continue      # (as before r3: a building-held stretch keeps its slot)
        w = 2.0 * float(lev.dt[yy[i], xx[i]])
        near = pts_all[(np.abs(pts_all[:, 0] - px[i]) < 8) & (np.abs(pts_all[:, 1] - pz[i]) < 8)]
        if len(near) < 3:
            taken.setdefault((gx, gz), []).append((px[i], pz[i])); continue
        u, s_, vt = np.linalg.svd(near - near.mean(0)); d = vt[0]
        h_ = float(lev.h(px[i], pz[i])) - DECK_T
        if h_ >= 3.0:
            why = pier_conflict(float(px[i]), float(pz[i]), w, (float(d[0]), float(d[1])), h_, obs)
            if why == 'column':
                cols = straddle_cols(float(px[i]), float(pz[i]), w, (float(d[0]), float(d[1])), h_, obs)
                if cols:
                    taken.setdefault((gx, gz), []).append((px[i], pz[i]))
                    sites.append(dict(x=float(px[i]), z=float(pz[i]), w=w, dir=(float(d[0]), float(d[1])), cols=cols)); rejected['straddle'] += 1
                    continue
            if why: rejected[why] += 1; continue
        taken.setdefault((gx, gz), []).append((px[i], pz[i]))
        sites.append(dict(x=float(px[i]), z=float(pz[i]), w=w, dir=(float(d[0]), float(d[1]))))
    # v2: the western sites are placed along the tracks
    sites = [q for q in sites if q['x'] >= WEST_X1]
    wsites, wnotes = west_piers(rail_b, lev, obs, blocked)
    sites += wsites
    # tiles
    x0, z0, x1, z1 = region.bounds
    tiles = []
    info = dict(max_grade=round(lev.max_grade(), 4), piers=0, stations=[], tiles=0, clip_area_m2=round(RAIL.intersection(clip).area, 1),
                pier_road_test=dict(source=rsrc, rejected_candidates=rejected, column_clear_m=PIER_ROAD_CLEAR, cap_clear_m=CAP_ROAD_CLEAR,
                                    sites=[[round(s_['x'], 2), round(s_['z'], 2)] + ([round(v, 2) for v in s_['cols']] if s_.get('cols') else []) for s_ in sites]),
                west_piers=wnotes,
                anchors={k: dict(level=(round(v[1], 2) if v[1] is not None else None), tag=v[2], note=v[3]) for k, v in STATIONS.items()})
    st_keys = [k for k, v in STATIONS.items() if v[4]]
    st_done = set()
    for ix in range(int(math.floor(x0 / TILE)), int(math.ceil(x1 / TILE))):
        for iz in range(int(math.floor(z0 / TILE)), int(math.ceil(z1 / TILE))):
            box = shapely.box(ix * TILE, iz * TILE, (ix + 1) * TILE, (iz + 1) * TILE)
            part = orient_all(rail_b.intersection(box).buffer(0))
            mine_st = [k for k in st_keys if k not in st_done and box.contains(ST_POLY[k].centroid)]
            if part.is_empty and not mine_st: continue
            c = (part if not part.is_empty else ST_POLY[mine_st[0]]).centroid
            key = f'airtrain_{ix}_{iz}'
            B = Bldg(key, f'AirTrain guideway tile {ix},{iz}', c.x, c.y, 'obs',
                     ['at_rail_polygon', 'at_section', 'at_station_domestic', 'at_stations', 'at_height_ext', 'at_height_general'],
                     dict(plan=dim('SFO Museum AirTrain Rail polygon', 'obs', 'BL-01 / BL-02'),
                          level=dim('station anchors (see airtrain_levels in the manifest), geodesic interpolation', 'inf', 'landside_airtrain.STATIONS'),
                          deck=dim(DECK_T, 'inf', 'app slab depth'), side_wall=dim(WALL_H, 'obs', 'photos l1 / l5 (level with the walkway) [low]')),
                     inferred=['guideway level between stations (interpolated)', 'deck depth %.1f m, side walls %.1f m' % (DECK_T, WALL_H),
                               'running pads %.2f x %.2f m at +-%.2f m, guide rail %.2f x %.2f m, twin walkway +%.1f m' % (PAD_W, PAD_H, PAD_OFF, BEAM_W, BEAM_H, WALKWAY_H),
                               'pier spacing %.0f m, column D %.1f / 2.4 m, cap %.1f m' % (PIER_DX, PIER_D, CAP_D)],
                     unknown=['station platform levels (see airtrain_levels)', 'enclosure / canopy heights'],
                     not_modelled=['walkways / railings of single-track sections', 'lamp posts, cable trays, power-rail details',
                                   'stair / elevator towers of the terminal-area stations (positions not measured)',
                                   'Grand Hyatt enclosed bridge, LTP pedestrian bridge (positions not measured)'])
            F = B.F; fac_w = facility_mouth()
            sh = MB(key + '_deck')
            if not part.is_empty:
                deck_shell(sh, F, part, lev, open_line=clip.boundary if not clip.is_empty else None, mouth=fac_w)
            det0, det1 = MB(key + '_piers0'), MB(key + '_piers1')
            trk0, trk1, rails0 = MB(key + '_track0'), MB(key + '_track1'), MB(key + '_rails0')
            coarse = MB(key + '_L2')
            if not part.is_empty:
                # LOD2 keeps the trough walls (review r1: the LOD2 tiles were 1.1 m low without them)
                deck_shell(coarse, F, part.simplify(0.6, preserve_topology=True), lev, walls=True, seg=12.0,
                           open_line=clip.boundary if not clip.is_empty else None, mouth=fac_w)
            if not part.is_empty:
                guide_beams(trk0, F, part, lev, lod=0, rails=rails0)
                guide_beams(trk1, F, part, lev, seg=8.0, lod=1)
            if walks:
                wk = orient_all(walks.intersection(box).buffer(0))
                if not wk.is_empty and wk.area > 1.0:
                    info['walkway_m2'] = round(info.get('walkway_m2', 0.0) + inter_walk(sh, rails0, F, lev, wk, 0), 1)
                    inter_walk(coarse, None, F, lev, wk.simplify(0.6, preserve_topology=True), 2)
            n_p = 0
            for s in sites:
                if not box.contains(Point(s['x'], s['z'])): continue
                pier(det0, F, s, lev, 10); pier(det1, F, s, lev, 6); pier(coarse, F, s, lev, 4, cap_box=False); n_p += 1
            info['piers'] += n_p
            sdet0, sdet1 = MB(key + '_st0'), MB(key + '_st1')
            for k in mine_st:
                ex = (station_exclude or {}).get(k)
                info['stations'].append(station(sh, sdet0, F, k, lev, 0, ex))
                station(MB('tmp'), sdet1, F, k, lev, 1, ex)
                station(coarse, None, F, k, lev, 2, ex)
                st_done.add(k)
                if k == 'RCC':
                    rcc_tower(sh, F, 0); rcc_tower(coarse, F, 2)
            if sh.empty() and det0.empty(): continue
            B.shells.append(Part(key + '_deck', sh, 'shell', 'obs', 'guideway deck + trough walls on the SFO Museum polygon; stations',
                                 ['at_rail_polygon', 'at_section']))
            if not det0.empty():
                B.details[0].append(Part(key + '_piers', det0, 'detail', 'inf', 'single-column T-piers every %.0f m (inf)' % PIER_DX, ['at_section']))
                B.details[1].append(Part(key + '_piers', det1, 'detail', 'inf', 'piers (6-sided)', ['at_section']))
            if not trk0.empty():
                B.details[0].append(Part(key + '_track', trk0, 'detail', 'obs', 'running pads, low centre guide rail, twin-section walkway (photos l1 / l5)', ['at_section']))
                B.details[1].append(Part(key + '_track', trk1, 'detail', 'obs', 'running pads, walkway (LOD1)', ['at_section']))
            if not rails0.empty():
                B.details[0].append(Part(key + '_handrails', rails0, 'detail', 'obs', 'walkway handrails: galvanised posts every 3 m, top + mid rail [obs l1; spacing inf]', ['at_section']))
            if not sdet0.empty():
                B.details[0].append(Part(key + '_stdet', sdet0, 'detail', 'obs', 'station posts, X-bracing, platform-door cabins', ['at_station_domestic', 'at_section']))
                B.details[1].append(Part(key + '_stdet', sdet1, 'detail', 'obs', 'station posts', ['at_station_domestic']))
            B.coarse.append(Part(key + '_L2', coarse, 'coarse', 'obs', 'guideway deck (coarse), piers, station roofs', ['at_rail_polygon']))
            B.anchors = dict(piers=n_p, stations=mine_st)
            tiles.append(B)
    info['tiles'] = len(tiles)
    info['_rail_b'] = rail_b      # (close-out r5 fix 2) the built deck polygon, for the vehicle envelope; popped by landside_geom.build_all
    info['rcc_tower'] = dict(D=RCC_TOWER['D'], top=RCC_TOWER['top'], oas=RCC_TOWER['oas'], world=RCC_TOWER['world'])
    return tiles, info, lev


def _raster(lev, g):
    import cv2
    m = np.zeros(lev.mask.shape, np.uint8)
    f = lambda r: np.array([[(x - lev.x0) / RES - 0.5, (z - lev.z0) / RES - 0.5] for x, z in r], np.float32)
    for p in polys(g):
        cv2.fillPoly(m, [np.round(f(p.exterior.coords) * 8).astype(np.int32)], 1, shift=3)
        for h in p.interiors:
            cv2.fillPoly(m, [np.round(f(h.coords) * 8).astype(np.int32)], 0, shift=3)
    return m.astype(bool)
