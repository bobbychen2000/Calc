"""Fetch OpenStreetMap buildings (with heights) and streets for the trip-map spots.

Source: OpenFreeMap vector tiles (OpenMapTiles schema, zoom 14 = full detail),
https://tiles.openfreemap.org/planet. Data (c) OpenStreetMap contributors, ODbL.

    python3 trip_map/fetch_osm.py [spot ...]     # -> trip_map/data/<spot>.geojson

Each output is a compact GeoJSON FeatureCollection (coordinates rounded to 5
decimals, ~1 m; roads simplified to ~1 m) with short properties:
  k  kind: "b" building, "r" road / path, "a" aeroway (airport only)
  h  building height m (render_height), mh min height m (only when > 0)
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
from shapely.geometry import MultiLineString, box, mapping, shape
from shapely.ops import linemerge, unary_union

TILEJSON = "https://tiles.openfreemap.org/planet"
Z = 14
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "data")
CACHE = os.path.join(HERE, ".tile_cache")

# (lon_min, lat_min, lon_max, lat_max), name
SPOTS = {
    "mco": ((-81.325, 28.400, -81.285, 28.445),
            "Orlando International Airport (MCO) - terminals A/B/C"),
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
}


def tile_range(bb):
    def xy(lon, lat):
        n = 2 ** Z
        x = (lon + 180) / 360 * n
        y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
        return int(x), int(y)
    x0, y1 = xy(bb[0], bb[1])
    x1, y0 = xy(bb[2], bb[3])
    return [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]


def tile_bounds(x, y):
    n = 2 ** Z
    lon = lambda xx: xx / n * 360 - 180
    lat = lambda yy: math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * yy / n))))
    return lon(x), lat(y + 1), lon(x + 1), lat(y)


def fetch(url_tmpl, x, y):
    os.makedirs(CACHE, exist_ok=True)
    p = os.path.join(CACHE, f"{Z}_{x}_{y}.pbf")
    if not os.path.exists(p):
        url = url_tmpl.replace("{z}", str(Z)).replace("{x}", str(x)).replace("{y}", str(y))
        req = urllib.request.Request(url, headers={"User-Agent": "trip-map-builder/1.0"})
        with urllib.request.urlopen(req, timeout=60) as r:
            data = r.read()
        with open(p, "wb") as f:
            f.write(data)
    with open(p, "rb") as f:
        return f.read()


def to_lonlat(geom, x, y, extent):
    """Tile-pixel GeoJSON geometry -> lon/lat (y_coord_down=True: y down, spec winding)."""
    n = 2 ** Z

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


def rnd(c):
    if isinstance(c, (int, float)):
        return round(c, 5)
    return [rnd(i) for i in c]


def build(spot):
    bb, title = SPOTS[spot]
    req = urllib.request.Request(TILEJSON, headers={"User-Agent": "trip-map-builder/1.0"})
    tmpl = json.load(urllib.request.urlopen(req, timeout=60))["tiles"][0]
    clip = box(*bb)
    buildings = {}      # key -> (props, [geoms])
    roads = {}          # (class, subclass, name, oneway, brunnel) -> [geoms]
    names = []
    aero = []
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

    out = {
        "type": "FeatureCollection",
        "name": spot,
        "title": title,
        "bbox": list(bb),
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
    nh = sum(1 for k, pr, _ in feats if k == "b" and "h" in pr)
    nr = sum(len(getattr(g, "geoms", [g])) for k, _p, g in feats if k == "r")
    nn = len({pr["n"] for k, pr, _ in feats if k == "r" and "n" in pr})
    print(f"{spot}: {nb} buildings ({nh} with height), {nr} road lines ({nn} street names), "
          f"{sum(1 for k, *_ in feats if k == 'a')} aeroway, {os.path.getsize(path)/1024:.0f} KB")


if __name__ == "__main__":
    for s in sys.argv[1:] or SPOTS:
        build(s)
