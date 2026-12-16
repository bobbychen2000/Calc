"""Fetch OpenStreetMap buildings (with heights) and streets for the trip-map spots.

Source: OpenFreeMap vector tiles (OpenMapTiles schema, zoom 14 = full detail),
https://tiles.openfreemap.org/planet. Data (c) OpenStreetMap contributors, ODbL.

    python3 trip_map/fetch_osm.py [spot ... | region]   # -> trip_map/data/<spot>.geojson
Each spot's file covers its core box plus a RING_M (1 km) ring; region.geojson is
the light base layer (water bodies >= ~0.25 km2 + motorways / trunks + World Drive,
zoom 11, ~30 m simplified, 4 decimals).

Each output is a compact GeoJSON FeatureCollection (coordinates rounded to 5
decimals, ~1 m; roads simplified to ~1 m) with short properties:
  k  kind: "b" building, "r" road / path, "a" aeroway (airport only),
     "p" named point (landmark / POI from the tiles' poi layer: n name, c class,
     s subclass, key 1 = the spot's main landmark, src "manual" = placed by
     hand where the tiles have no such point), "w" water (region.geojson only)
  h  building height m (render_height), mh min height m (only when > 0),
     est 1 = h estimated here (OSM has none; EST_HEIGHT)
  c  road class (motorway, primary, ..., path, service), s subclass, n name,
     o oneway (1), br brunnel (bridge / tunnel)
Building parts cut by tile edges are unioned back together (OpenFreeMap packs
same-height buildings into one tile feature, so adjacent touching buildings of
equal height come out as one footprint).
"""
import json
import math
import os
import sys
import urllib.request

import mapbox_vector_tile
from shapely.geometry import MultiLineString, Point, box, mapping, shape
from shapely.ops import linemerge, unary_union

TILEJSON = "https://tiles.openfreemap.org/planet"
Z = 14
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "data")
CACHE = os.path.join(HERE, ".tile_cache")

# Core box (lon_min, lat_min, lon_max, lat_max) and title; every file covers the
# core box plus RING on each side, so the surroundings are not empty.
RING_M = 1000
RING = (RING_M / 111320 / math.cos(math.radians(28.4)), RING_M / 110570)   # (dlon, dlat)


def around(lon, lat, half_m=600):
    """A core box of +-half_m metres round a point."""
    dx = half_m / 111320 / math.cos(math.radians(lat))
    dy = half_m / 110570
    return (round(lon - dx, 4), round(lat - dy, 4), round(lon + dx, 4), round(lat + dy, 4))


SPOTS = {
    "mco": ((-81.325, 28.400, -81.285, 28.445),
            "Orlando International Airport (MCO) - terminals A/B/C, Hyatt Regency in the main terminal"),
    "port_canaveral": ((-80.645, 28.398, -80.585, 28.418),
                       "Port Canaveral cruise terminals"),
    "magic_kingdom": ((-81.592, 28.402, -81.572, 28.426),
                      "Magic Kingdom + Transportation & Ticket Center"),
    "epcot": ((-81.558, 28.362, -81.540, 28.380), "EPCOT"),
    # Walt Disney World hotels
    "contemporary": ((-81.5790, 28.4120, -81.5705, 28.4185), "Disney's Contemporary Resort"),
    "grand_floridian": ((-81.5935, 28.4070, -81.5830, 28.4150),
                        "Disney's Grand Floridian Resort & Spa"),
    "polynesian": ((-81.5905, 28.4010, -81.5800, 28.4100), "Disney's Polynesian Village Resort"),
    "beach_yacht_club": ((-81.5615, 28.3655, -81.5525, 28.3735),
                         "Disney's Beach Club & Yacht Club Resorts"),
    # Added 2026-12-16
    "swan_dolphin_boardwalk": ((-81.5640, 28.3620, -81.5530, 28.3700),
                               "Walt Disney World Swan & Dolphin + BoardWalk"),
    "hollywood_studios": ((-81.5650, 28.3500, -81.5540, 28.3620),
                          "Disney's Hollywood Studios (incl. Tower of Terror)"),
    "animal_kingdom": ((-81.5970, 28.3520, -81.5830, 28.3650),
                       "Disney's Animal Kingdom (Tree of Life)"),
    "animal_kingdom_lodge": ((-81.6110, 28.3460, -81.5990, 28.3560),
                             "Disney's Animal Kingdom Lodge - Jambo House & Kidani Village"),
    "wilderness_lodge": (around(-81.5741, 28.4094, 450), "Disney's Wilderness Lodge"),
    "disney_springs": ((-81.5270, 28.3650, -81.5130, 28.3730), "Disney Springs"),
    # OSM poi "Gaylord Palms Resort & Convention Center" at -81.5279, 28.3425 (6000 W Osceola
    # Pkwy); the first box (-81.4048, 28.3449) was ~12 km east, beside Gatorland.
    "gaylord_palms": (around(-81.5279, 28.3425, 600), "Gaylord Palms Resort & Convention Center"),
    "gatorland": (around(-81.4027, 28.3557, 450), "Gatorland"),
    "crayola_florida_mall": (around(-81.3955, 28.4466, 500),
                             "Crayola Experience at The Florida Mall"),
    "orlando_science_center": (around(-81.3681, 28.5724, 400), "Orlando Science Center"),
    "kennedy_space_center": (around(-80.6815, 28.5243, 700),
                             "Kennedy Space Center Visitor Complex"),
    "launch_pads": ((-80.5920, 28.5520, -80.5650, 28.5900),
                    "Cape Canaveral launch pads SLC-40 / SLC-41"),
    # The pier itself (OSM poi "Cocoa Beach Pier" at -80.6019, 28.3677), not 28.32.
    "cocoa_beach_pier": (around(-80.6019, 28.3677, 500), "Cocoa Beach Pier"),
}

# Named points to flag with "key": 1 (the spot's main landmarks), matched by
# case-insensitive substring on the POI name.
KEY = {
    "mco": ("Hyatt Regency Orlando International Airport",),
    "port_canaveral": ("Port Canaveral Terminal",),
    "magic_kingdom": ("Cinderella Castle", "Magic Kingdom", "Transportation and Ticket Center"),
    "epcot": ("Spaceship Earth", "EPCOT"),
    "contemporary": ("Contemporary", "Bay Lake Tower"),
    "grand_floridian": ("Grand Floridian",),
    "polynesian": ("Polynesian",),
    "beach_yacht_club": ("Beach Club", "Yacht Club"),
    "swan_dolphin_boardwalk": ("Swan", "Dolphin", "BoardWalk"),
    "hollywood_studios": ("Tower of Terror", "Hollywood Studios"),
    "animal_kingdom": ("Tree of Life", "Animal Kingdom"),
    "animal_kingdom_lodge": ("Jambo", "Kidani", "Animal Kingdom Lodge"),
    "wilderness_lodge": ("Wilderness Lodge",),
    "disney_springs": ("Disney Springs",),
    "gaylord_palms": ("Gaylord Palms",),
    "gatorland": ("Gatorland",),
    "crayola_florida_mall": ("Crayola", "Florida Mall"),
    "orlando_science_center": ("Orlando Science Center",),
    "kennedy_space_center": ("Kennedy Space Center", "Atlantis", "Saturn V", "Rocket Garden"),
    "launch_pads": ("Launch Complex", "SLC"),
    "cocoa_beach_pier": ("Cocoa Beach Pier", "Westgate Cocoa Beach Pier"),
}

# Names that a KEY substring also catches but are not landmarks.
KEY_SKIP = ("parking", "restroom", "locker", "bus station", "cast ", "security", "kitchen",
            "booth", "dock", "cart", "jambo shuttle", "kidani shuttle", "engineering", "services", "electrify",
            "tesla", "bay ", "superstop", "lot", "grounds", "activities", "volleyball",
            "information center", "embarkation", "buses to", "station", "lawn")

# Landmarks the tiles' poi layer leaves out at zoom 14, placed by hand ("src": "manual").
MANUAL = {
    "animal_kingdom": (("Tree of Life", -81.5903, 28.3576, "attraction", "landmark"),),
    "launch_pads": (("Space Launch Complex 40 (SLC-40)", -80.5774, 28.5619, "attraction", "launch_pad"),
                    ("Space Launch Complex 41 (SLC-41)", -80.5830, 28.5834, "attraction", "launch_pad")),
}

# Estimated heights for key buildings OSM gives none: the building containing the point
# gets h and "est": 1.  Gaylord Palms: ~6-storey hotel wings round a glass atrium roof
# (~28 m); the one OSM footprint also holds the lower convention centre.
EST_HEIGHT = {
    "gaylord_palms": ((-81.52793, 28.34250, 28.0),),
}

# Regional base layer: water + major roads only, at low zoom.
REGION = {"bbox": (-81.66, 28.25, -80.52, 28.70), "z": 11,
          "roads": ("motorway", "trunk"), "named": ("World Dr", "World Drive")}


def area(spot):
    b = SPOTS[spot][0]
    return (round(b[0] - RING[0], 4), round(b[1] - RING[1], 4),
            round(b[2] + RING[0], 4), round(b[3] + RING[1], 4))


def tile_range(bb, z=Z):
    def xy(lon, lat):
        n = 2 ** z
        x = (lon + 180) / 360 * n
        y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
        return int(x), int(y)
    x0, y1 = xy(bb[0], bb[1])
    x1, y0 = xy(bb[2], bb[3])
    return [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]


def tile_bounds(x, y, z=Z):
    n = 2 ** z
    lon = lambda xx: xx / n * 360 - 180
    lat = lambda yy: math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * yy / n))))
    return lon(x), lat(y + 1), lon(x + 1), lat(y)


def fetch(url_tmpl, x, y, z=Z):
    os.makedirs(CACHE, exist_ok=True)
    p = os.path.join(CACHE, f"{z}_{x}_{y}.pbf")
    if not os.path.exists(p):
        url = url_tmpl.replace("{z}", str(z)).replace("{x}", str(x)).replace("{y}", str(y))
        req = urllib.request.Request(url, headers={"User-Agent": "trip-map-builder/1.0"})
        with urllib.request.urlopen(req, timeout=60) as r:
            data = r.read()
        with open(p, "wb") as f:
            f.write(data)
    with open(p, "rb") as f:
        return f.read()


def to_lonlat(geom, x, y, extent, z=Z):
    """Tile-pixel GeoJSON geometry -> lon/lat (y_coord_down=True: y down, spec winding)."""
    n = 2 ** z

    def conv(c):
        px, py = c[0], c[1]
        X = x + px / extent
        Y = y + py / extent
        lon = X / n * 360 - 180
        lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * Y / n))))
        return (lon, lat)

    def walk(c):
        if isinstance(c[0], (int, float)):
            return conv(c)
        return [walk(i) for i in c]

    return {"type": geom["type"], "coordinates": walk(geom["coordinates"])}


def rnd(c, nd=5):
    if isinstance(c, (int, float)):
        return round(c, nd)
    return [rnd(i, nd) for i in c]


def build(spot):
    core, title = SPOTS[spot]
    bb = area(spot)
    req = urllib.request.Request(TILEJSON, headers={"User-Agent": "trip-map-builder/1.0"})
    tmpl = json.load(urllib.request.urlopen(req, timeout=60))["tiles"][0]
    clip = box(*bb)
    buildings = {}      # key -> (props, [geoms])
    roads = {}          # (class, subclass, name, oneway, brunnel) -> [geoms]
    names = []
    aero = []
    pois = {}
    for (x, y) in tile_range(bb):
        raw = fetch(tmpl, x, y)
        t = mapbox_vector_tile.decode(raw, default_options={"y_coord_down": True})
        tb = box(*tile_bounds(x, y)).intersection(clip)
        if tb.is_empty:
            continue
        for lname, layer in t.items():
            ext = layer.get("extent", 4096)
            for f in layer["features"]:
                g = shape(to_lonlat(f["geometry"], x, y, ext))
                if not g.is_valid:
                    g = g.buffer(0)
                g = g.intersection(tb)
                if g.is_empty:
                    continue
                p = f["properties"]
                if lname == "building":
                    # One tile feature = many buildings sharing a height.
                    h = p.get("render_height")
                    mh = p.get("render_min_height") or 0
                    buildings.setdefault((h, mh), []).extend(
                        q for q in getattr(g, "geoms", [g]) if q.geom_type == "Polygon")
                elif lname == "transportation":
                    k = (p.get("class"), p.get("subclass"), None,
                         1 if p.get("oneway") == 1 else 0, p.get("brunnel"))
                    roads.setdefault(k, []).append(g)
                elif lname == "transportation_name" and p.get("name"):
                    names.append((p.get("name"), p.get("class"), g))
                elif lname == "poi" and p.get("name") and g.geom_type == "Point":
                    pois.setdefault((p["name"], p.get("class")), (p.get("subclass"), g))
                elif lname == "aeroway":
                    aero.append((p.get("class"), p.get("ref"), g))

    feats = []
    for (h, mh), gs in buildings.items():
        # Rejoin pieces cut at tile edges (touching same-height buildings merge too).
        u = unary_union([q.buffer(1e-8) for q in gs]).buffer(-1e-8)
        for g in getattr(u, "geoms", [u]):
            if g.geom_type != "Polygon" or g.area < 1e-10:
                continue
            pr = {"k": "b"}
            if h is not None:
                pr["h"] = round(float(h), 1)
            if mh:
                pr["mh"] = round(float(mh), 1)
            feats.append(("b", pr, g.simplify(2e-6)))

    # Attach names to road geometry where a named line overlaps it.
    for (c, s, _n, o, br), gs in roads.items():
        lines = [p for g in gs for p in getattr(g, "geoms", [g])
                 if p.geom_type in ("LineString", "Polygon")]
        ls = [p for p in lines if p.geom_type == "LineString"]
        polys = [p for p in lines if p.geom_type == "Polygon"]
        if ls:
            m = linemerge(ls)
            for part in getattr(m, "geoms", [m]):
                pr = {"k": "r", "c": c}
                if s and s != c:
                    pr["s"] = s
                if o:
                    pr["o"] = 1
                if br:
                    pr["br"] = br
                feats.append(("r", pr, part.simplify(8e-6)))
        for p in polys:   # pedestrian areas / plazas
            pr = {"k": "r", "c": c, "area": 1}
            if s and s != c:
                pr["s"] = s
            feats.append(("r", pr, p))

    # Names: match each road line to the nearest named line of the same class.
    named = {}
    for n, c, g in names:
        named.setdefault(c, []).append((n, g.buffer(2e-5)))
    for kind, pr, g in feats:
        if kind != "r" or pr.get("area"):
            continue
        for n, zone in named.get(pr["c"], []):
            if g.length and g.intersection(zone).length > 0.6 * g.length:
                pr["n"] = n
                break

    # Pack road lines with identical properties into one MultiLineString each.
    packed, rest = {}, []
    for kind, pr, g in feats:
        if kind == "r" and g.geom_type == "LineString":
            packed.setdefault(json.dumps(pr, sort_keys=True), (pr, []))[1].append(g)
        else:
            rest.append((kind, pr, g))
    feats = rest + [("r", pr, gs[0] if len(gs) == 1 else MultiLineString(gs))
                    for pr, gs in packed.values()]

    for c, ref, g in aero:
        pr = {"k": "a", "c": c}
        if ref:
            pr["ref"] = ref
        feats.append(("a", pr, g))

    for lon, lat, h in EST_HEIGHT.get(spot, ()):
        pt = Point(lon, lat)
        for _k, pr, g in feats:
            if pr["k"] == "b" and "est" not in pr and g.contains(pt):
                if pr.get("h") in (None, 5.0):
                    pr["h"], pr["est"] = h, 1
                break

    for (n, c), (sc, g) in pois.items():
        pr = {"k": "p", "n": n, "c": c}
        if sc and sc != c:
            pr["s"] = sc
        nl = n.lower()
        if (any(w.lower() in nl for w in KEY.get(spot, ()))
                and (spot == "port_canaveral" or not any(w in nl for w in KEY_SKIP))):
            pr["key"] = 1
        feats.append(("p", pr, g))
    for n, lon, lat, c, sc in MANUAL.get(spot, ()):
        feats.append(("p", {"k": "p", "n": n, "c": c, "s": sc, "key": 1, "src": "manual"},
                      Point(lon, lat)))

    out = {
        "type": "FeatureCollection",
        "name": spot,
        "title": title,
        "bbox": list(bb),
        "core_bbox": list(core),
        "key_points": sorted({pr["n"] for _k, pr, _g in feats if pr.get("key")}),
        "attribution": "(c) OpenStreetMap contributors, ODbL; tiles: OpenFreeMap (OpenMapTiles schema)",
        "source": tmpl.split("/{z}")[0],
        "features": [{"type": "Feature", "properties": pr,
                      "geometry": {"type": g.geom_type, "coordinates": rnd(mapping(g)["coordinates"])}}
                     for _k, pr, g in feats],
    }
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, f"{spot}.geojson")
    with open(path, "w") as f:
        json.dump(out, f, separators=(",", ":"))
    nb = sum(1 for k, *_ in feats if k == "b")
    nh = sum(1 for k, pr, _ in feats if k == "b" and pr.get("h") not in (None, 5.0))
    nr = sum(len(getattr(g, "geoms", [g])) for k, _p, g in feats if k == "r")
    nn = len({pr["n"] for k, pr, _ in feats if k == "r" and "n" in pr})
    print(f"{spot}: {nb} buildings ({nh} with a height other than the 5 m default), {nr} road lines ({nn} street names), "
          f"{sum(1 for k, *_ in feats if k == 'a')} aeroway, "
          f"{sum(1 for k, *_ in feats if k == 'p')} named points, {os.path.getsize(path)/1024:.0f} KB")
    return {"file": f"data/{spot}.geojson", "title": title, "bbox": list(bb), "buildings": nb,
            "real_h": nh, "key_points": out["key_points"], "kb": round(os.path.getsize(path) / 1024)}


def build_region():
    """Water and major roads (motorway / trunk, World Drive) over the whole trip area."""
    bb, z = REGION["bbox"], REGION["z"]
    req = urllib.request.Request(TILEJSON, headers={"User-Agent": "trip-map-builder/1.0"})
    tmpl = json.load(urllib.request.urlopen(req, timeout=60))["tiles"][0]
    clip = box(*bb)
    water, roads = [], {}
    for (x, y) in tile_range(bb, z):
        t = mapbox_vector_tile.decode(fetch(tmpl, x, y, z), default_options={"y_coord_down": True})
        tb = box(*tile_bounds(x, y, z)).intersection(clip)
        for lname in ("water", "transportation_name"):
            layer = t.get(lname)
            if not layer:
                continue
            for f in layer["features"]:
                p = f["properties"]
                if lname == "transportation_name":
                    nm = p.get("name") or ""
                    if p.get("class") not in REGION["roads"] and not any(w in nm for w in REGION["named"]):
                        continue
                g = shape(to_lonlat(f["geometry"], x, y, layer.get("extent", 4096), z))
                if not g.is_valid:
                    g = g.buffer(0)
                g = g.intersection(tb)
                if g.is_empty:
                    continue
                if lname == "water":
                    water.extend(q for q in getattr(g, "geoms", [g]) if q.geom_type == "Polygon")
                else:
                    key = (p.get("class"), p.get("ref") or "", p.get("name") or "")
                    roads.setdefault(key, []).extend(
                        q for q in getattr(g, "geoms", [g]) if q.geom_type == "LineString")
    feats = []
    w = unary_union([q.buffer(1e-7) for q in water]).buffer(-1e-7).simplify(3e-4)
    for g in getattr(w, "geoms", [w]):
        if g.geom_type == "Polygon" and g.area > 2e-5:   # >= ~0.25 km2: lakes, lagoons, rivers
            feats.append(({"k": "w"}, g))
    for (c, ref, n), ls in roads.items():
        if not ls:
            continue
        m = linemerge(ls).simplify(1.5e-4)
        if m.is_empty or m.geom_type not in ("LineString", "MultiLineString"):
            continue
        pr = {"k": "r", "c": c}
        if ref:
            pr["ref"] = ref
        if n:
            pr["n"] = n
        feats.append((pr, m))
    out = {"type": "FeatureCollection", "name": "region", "bbox": list(bb),
           "title": "Region base: water + major roads, Walt Disney World to Port Canaveral / KSC",
           "attribution": "(c) OpenStreetMap contributors, ODbL; tiles: OpenFreeMap (OpenMapTiles schema)",
           "features": [{"type": "Feature", "properties": pr,
                         "geometry": {"type": g.geom_type, "coordinates": rnd(mapping(g)["coordinates"], 4)}}
                        for pr, g in feats]}
    path = os.path.join(OUT, "region.geojson")
    with open(path, "w") as f:
        json.dump(out, f, separators=(",", ":"))
    refs = sorted({pr.get("ref") or pr.get("n", "") for pr, _ in feats if pr["k"] == "r"})
    print(f"region: {sum(pr['k'] == 'w' for pr, _ in feats)} water polygons, roads {refs}, "
          f"{os.path.getsize(path)/1024:.0f} KB")
    return {"file": "data/region.geojson", "title": out["title"], "bbox": list(bb),
            "kb": round(os.path.getsize(path) / 1024)}


if __name__ == "__main__":
    args = sys.argv[1:]
    stats = []
    if not args or "region" in args:
        stats.append(build_region())
    for s in ([a for a in args if a != "region"] if args else SPOTS):
        stats.append(build(s))
    if not args:
        with open(os.path.join(OUT, "index.json"), "w") as f:
            json.dump(stats, f, indent=1)
