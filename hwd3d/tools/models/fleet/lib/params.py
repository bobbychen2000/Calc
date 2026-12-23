"""
Numbers with their evidence (package A1): V (a number), Tab (a table), TypeParams (everything a type builder is given), facts.json.

    types/<type>/params.py     P = TypeParams(icao=..., cls=..., facts='facts.json', dims=dict(span=V(11.00, 'obs', 'span'), ...), ...)
    types/<type>/facts.json    {"rows": [ ... ]}, the machine-readable twin of the table in FACTS.md; one row:
        id       unique name, cited by V / Tab
        value    number, or list of numbers, as printed or measured; null for a BASIS row (a modelling choice or a fitted table: then `basis` is required)
        unit     m mm in ft deg m2 ft2 rpm kg lb count 1 (UNITS; V is always SI: m, m2, kg, deg, rpm)
        tag      'obs' = printed in the source, figure quoted | 'inf' = read off a drawing, derived or chosen, method given
        tol      optional: how far the BUILT model may be off, in `unit` (default: 0.5 % or 10 mm for obs, 2 % for inf, docs/phase3_fleet_design.md 5.1)
        source   document, page (obs: required)            quoted  the figure as printed (obs: required; must occur in FACTS.md word for word)
        basis    method or reason in one line (inf: required)
        doc      true = documentation only, no parameter cites it

PRIVACY AND LICENCE.  No reading digitised from a manufacturer drawing goes into params.py, facts.json or FACTS.md: they stay in the gitignored
refs/cache/local/models/.  A committed table (Tab) is our own fitted line, tagged inf, with one basis row.
"""
from __future__ import annotations
import importlib.util
import json
import math
import sys
from pathlib import Path

FLEET = Path(__file__).resolve().parents[1]           # tools/models/fleet
TYPES = FLEET / "types"                               # (never give it an __init__.py: a package named `types` would shadow Python's own module)
HWD = FLEET.parents[2]                                # hwd3d

UNITS = {"m": 1.0, "mm": 1e-3, "in": 0.0254, "ft": 0.3048, "deg": 1.0, "m2": 1.0, "ft2": 0.3048 ** 2, "rpm": 1.0, "kg": 1.0, "lb": 0.45359237,
         "count": 1.0, "1": 1.0}
TAGS = ("obs", "inf")
REL, ABS = 5e-4, 5e-4                                  # a V may differ from its fact by rounding only

# class of a type -> livery class (weights of the palettes) and what it needs
CLASSES = {"single_hw": "single", "single_lw": "single", "jet": "jet", "heli": "heli"}
# limits of docs/phase3_fleet_design.md 4.3: triangles per level, movers, bytes of the packed file.  Jets, raised on 2026-12-23: the two of the first wave matter most, a followed jet is drawn at L1 and filmed at
# L0, and few of them are ever close at once (the ramp row of test_fleet.mjs counts 20 of a jet type, 60 of the others)
BUDGETS = {
    "single": dict(L0=200_000, interior=20_000, L1=60_000, L2=8_000, L3=1_200, S0=14_000, movers=16, bytes=2_000_000),
    "jet":    dict(L0=330_000, interior=20_000, L1=110_000, L2=14_000, L3=1_400, S0=24_000, movers=32, bytes=3_500_000),
    "heli":   dict(L0=190_000, interior=25_000, L1=60_000, L2=9_000, L3=1_600, S0=16_000, movers=7, bytes=2_000_000),
}


class V(float):
    """A number with its evidence: V(value, tag, fact).  value in SI units (m, m2, kg, deg, rpm); tag 'obs' | 'inf'; fact = row id of facts.json.
    It is a float in every computation (the result is a plain float); int(v) for counts."""
    __slots__ = ("tag", "fact")

    def __new__(cls, value, tag, fact):
        if tag not in TAGS:
            raise ValueError(f"V({value}): tag must be 'obs' or 'inf', not {tag!r}")
        if not isinstance(fact, str) or not fact:
            raise ValueError(f"V({value}): give the id of its row in facts.json")
        o = float.__new__(cls, value)
        o.tag, o.fact = tag, fact
        return o

    def __repr__(self):
        return f"V({float(self)!r}, {self.tag!r}, {self.fact!r})"

    def __getnewargs__(self):
        return (float(self), self.tag, self.fact)


class Tab(tuple):
    """A table with its evidence: Tab(rows, tag, fact), e.g. a control line [(x, z), ...] or the flap settings (0, 10, 20, 30).  A tuple (of tuples) in every
    computation; np.asarray(tab) is the array."""

    def __new__(cls, rows, tag, fact):
        if tag not in TAGS:
            raise ValueError(f"Tab: tag must be 'obs' or 'inf', not {tag!r}")
        if not isinstance(fact, str) or not fact:
            raise ValueError("Tab: give the id of its row in facts.json")
        freeze = lambda r: tuple(freeze(q) for q in r) if isinstance(r, (list, tuple)) else r
        o = tuple.__new__(cls, freeze(rows))
        o.tag, o.fact = tag, fact
        return o

    def __repr__(self):
        return f"Tab(<{len(self)} rows>, {self.tag!r}, {self.fact!r})"

    def flat(self):
        """All numbers of the table in reading order."""
        out = []

        def go(r):
            for q in r:
                go(q) if isinstance(q, tuple) else out.append(q)
        go(self)
        return out


class Group(dict):
    """A dict whose keys are attributes too: P.dims.span is P.dims['span']; a missing key names the group in the error."""

    def __init__(self, d, path=""):
        super().__init__({k: Group(v, f"{path}.{k}") if isinstance(v, dict) and not isinstance(v, Group) else v for k, v in d.items()})
        object.__setattr__(self, "_path", path)

    def __getattr__(self, k):
        try:
            return self[k]
        except KeyError:
            raise AttributeError(f"{self._path or 'params'} has no {k!r}; it has {sorted(self)}") from None

    def __setattr__(self, k, v):
        raise AttributeError("parameters are read only: change types/<type>/params.py")


class TypeParams:
    """All numbers of one type.  Groups (dicts; every number in them a V, every table a Tab; the free-form groups are exempt):

      dims       length, height, and span (fixed wing) or rotor (heli: main rotor diameter); also track, wheelbase, width, wing_area, tail_span, prop_clearance ...
                 height = PARKED height (design 5.1: not the FAA database's maximum with the nose strut compressed)
      attitude   how the level airframe stands: pitch (deg, + nose up), x0, z0 (the point of the level axes it is turned about: the main contact), sink (m,
                 lowered after the turn: tyres and legs under load).  Missing = level axes are parked axes
      body       control lines and section laws of lib/body.py        wing, tail     planform stations, control surfaces, travels
      glazing    outlines        gear | skids        points, tyres, travels        nacelle, rotor
      power      kind 'prop' | 'jet' | 'rotor'; prop: blades, dia, pitch 'fixed' | 'constant', rpm_run, rpm_idle        doors, lamps, interior, details
    free-form (plain values allowed, never a hidden dimension):
      checks     extra dimension checks: {name: V}          budget    own limits, only below BUDGETS
      livery     exclude=['layout:Palette', '*:Palette', ...] (design 3.3), wing_base='upper' ...
      materials  {name: (rgba, metallic, roughness[, ext])}: this type's values for names of kernel.MATERIALS (tinted panes, glass_far)
      look, deck fields handed to the app's registry as they are (js/aircraft/models.js)
    aliases      other ICAO designators this mesh stands for (design 1.5: length, span and height within 2 %, differences listed in FACTS.md)"""
    GROUPS = ("dims", "attitude", "body", "wing", "tail", "glazing", "gear", "skids", "power", "nacelle", "rotor", "doors", "lamps", "interior", "details")
    FREE = ("checks", "budget", "livery", "materials", "look", "deck")

    def __init__(self, icao, cls, facts="facts.json", name=None, aliases=(), **groups):
        if cls not in CLASSES:
            raise ValueError(f"cls {cls!r}: one of {sorted(CLASSES)}")
        bad = [k for k in groups if k not in self.GROUPS + self.FREE]
        if bad:
            raise ValueError(f"{icao}: unknown parameter groups {bad}; known: {self.GROUPS + self.FREE}")
        self.icao, self.cls, self.name, self.aliases = icao, cls, name or icao, tuple(aliases)
        self.livery_class = CLASSES[cls]
        self.facts_file, self.dir, self.facts = facts, None, {}
        for k in self.GROUPS + self.FREE:
            setattr(self, k, Group(groups.get(k) or {}, k))
        need = ("length", "height", "rotor" if cls == "heli" else "span")
        miss = [k for k in need if k not in self.dims]
        if miss:
            raise ValueError(f"{icao}: dims needs {miss}")

    # ---------------------------------------------------------------- facts
    def bind(self, directory) -> "TypeParams":
        """Load facts.json of the type's directory (load_type does this)."""
        self.dir = Path(directory)
        self.facts = load_facts(self.dir / self.facts_file)
        return self

    def fact(self, fid) -> dict:
        """Row of facts.json by id."""
        if fid not in self.facts:
            raise KeyError(f"{self.icao}: no fact {fid!r} in {self.facts_file}")
        return self.facts[fid]

    def tolerance(self, v) -> float:
        """How far (SI) the built model may be from the V: the fact's tol, else 0.5 % or 10 mm for obs, 2 % for inf (areas and angles: per cent only)."""
        f = self.facts.get(v.fact, {})
        if f.get("tol") is not None:
            return float(f["tol"]) * UNITS[f["unit"]]
        rel = 0.005 if v.tag == "obs" else 0.02
        return max(rel * abs(float(v)), 0.010 if UNITS_KIND.get(f.get("unit")) == "length" else 0.0)

    def leaves(self):
        """(path, value) of every leaf of the groups."""
        def go(o, path):
            if isinstance(o, dict):
                for k, v in o.items():
                    yield from go(v, f"{path}.{k}")
            elif isinstance(o, list) or (type(o) is tuple):
                for i, v in enumerate(o):
                    yield from go(v, f"{path}[{i}]")
            else:
                yield path, o
        for g in self.GROUPS + self.FREE:
            yield from go(getattr(self, g), g)

    def check(self) -> list:
        """Everything wrong with the numbers, one sentence each ([] = clean): numbers without evidence, ids without a row, values or tags that differ
        from their row, rows nobody cites, obs rows without source or quoted figure, quoted figures that do not occur in FACTS.md."""
        out, used = [], set()
        for path, v in self.leaves():
            free = path.split(".")[0].split("[")[0] in self.FREE
            if isinstance(v, (V, Tab)):
                used.add(v.fact)
                f = self.facts.get(v.fact)
                if f is None:
                    out.append(f"{path}: no fact {v.fact!r}")
                    continue
                if f["tag"] != v.tag:
                    out.append(f"{path}: tagged {v.tag}, its fact {v.fact!r} is {f['tag']}")
                if f.get("value") is not None:
                    k = UNITS[f["unit"]]
                    a = v.flat() if isinstance(v, Tab) else [float(v)]
                    b = f["value"] if isinstance(f["value"], list) else [f["value"]]
                    b = [float(q) * k for q in _flat(b)]
                    if len(a) != len(b) or any(abs(x - y) > max(ABS, REL * abs(y)) for x, y in zip(a, b)):
                        out.append(f"{path}: {a} differs from fact {v.fact!r} = {f['value']} {f['unit']}")
                elif v.tag == "obs":
                    out.append(f"{path}: obs, but fact {v.fact!r} has no value")
            elif not free and isinstance(v, (int, float)) and not isinstance(v, bool):
                out.append(f"{path}: bare number {v!r} (write V(value, tag, fact) or Tab(rows, tag, fact))")
        md = self.dir / "FACTS.md" if self.dir else None
        text = " ".join(md.read_text(encoding="utf8").split()) if md and md.exists() else None
        if text is None:
            out.append("FACTS.md is missing")
        for fid, f in self.facts.items():
            if fid not in used and not f.get("doc"):
                out.append(f"fact {fid!r} is cited by nothing (use it, or mark it \"doc\": true)")
            q = f.get("quoted")
            if q and text is not None and " ".join(q.split()) not in text:
                out.append(f"fact {fid!r}: the quoted figure {q!r} does not occur in FACTS.md")
        return out

    def dump(self) -> dict:
        """The numbers for <type>_meta.json (tools/models/fleet/test_fleet.mjs reads them): V -> {v, tag, fact}; Tab -> {rows, tag, fact} without the table."""
        def go(o):
            if isinstance(o, V):
                return {"v": float(o), "tag": o.tag, "fact": o.fact}
            if isinstance(o, Tab):
                f = o.flat()
                return dict({"rows": len(o), "tag": o.tag, "fact": o.fact}, **({"v": f} if len(f) <= 8 else {}))
            if isinstance(o, dict):
                return {k: go(v) for k, v in o.items()}
            if isinstance(o, (list, tuple)):
                return [go(v) for v in o]
            return o
        return {g: go(getattr(self, g)) for g in self.GROUPS + self.FREE if getattr(self, g)}

    def limits(self) -> dict:
        """Budget of the type: BUDGETS of its class, lowered by P.budget."""
        b = dict(BUDGETS[self.livery_class])
        for k, v in self.budget.items():
            if k not in b:
                raise ValueError(f"{self.icao}: budget has no {k!r}")
            if v > b[k] and k != "bytes":
                raise ValueError(f"{self.icao}: budget {k} = {v} is above the class limit {b[k]}")
            b[k] = v
        return b


UNITS_KIND = {u: "length" for u in ("m", "mm", "in", "ft")}


def _flat(a):
    out = []
    for q in a:
        out += _flat(q) if isinstance(q, (list, tuple)) else [q]
    return out


def load_facts(path) -> dict:
    """facts.json -> {id: row}, each row checked against the schema of the header (ValueError names every fault)."""
    path = Path(path)
    data = json.loads(path.read_text(encoding="utf8"))
    out, bad = {}, []
    for i, r in enumerate(data["rows"]):
        fid = r.get("id")
        where = f"{path.name} row {i} ({fid})"
        if not isinstance(fid, str) or not fid or fid in out:
            bad.append(f"{where}: missing or repeated id")
            continue
        extra = set(r) - {"id", "value", "unit", "tag", "tol", "source", "quoted", "basis", "doc", "note"}
        if extra:
            bad.append(f"{where}: unknown keys {sorted(extra)}")
        if r.get("tag") not in TAGS:
            bad.append(f"{where}: tag must be obs or inf")
        if r.get("value") is not None:
            if r.get("unit") not in UNITS:
                bad.append(f"{where}: unit {r.get('unit')!r}; one of {sorted(UNITS)}")
            if not all(isinstance(q, (int, float)) and math.isfinite(q) for q in _flat([r["value"]])):
                bad.append(f"{where}: value must be a number or a list of numbers")
        if r.get("tag") == "obs" and not (r.get("source") and r.get("quoted")):
            bad.append(f"{where}: obs needs source and quoted")
        if r.get("tag") == "inf" and not r.get("basis"):
            bad.append(f"{where}: inf needs basis")
        out[fid] = r
    if bad:
        raise ValueError("\n".join(bad))
    return out


# ------------------------------------------------------------------------------------------------ drafting: outlines drawn from a few design numbers
# A committed outline is a construction (sides with a place and a slope, radii, printed sizes), never a list of points read from somebody's drawing.  A line is (x, z, deg): a point on it and its
# slope, 0 = along + x, 90 = along + z.  All return plain tuples; wrap them in Tab(..., 'inf', fact).
def meet(a, b):
    """Where two lines (x, z, deg) cross -> (x, z)."""
    (x0, z0, p), (x1, z1, q) = ([float(v) for v in l_] for l_ in (a, b))
    p, q = math.radians(p), math.radians(q)
    d = math.sin(q - p)
    if abs(d) < 1e-6:
        raise ValueError(f"meet: {a} and {b} are parallel")
    t = ((x1 - x0) * math.sin(q) - (z1 - z0) * math.cos(q)) / d
    return (x0 + t * math.cos(p), z0 + t * math.sin(p))


def sides(*lines):
    """Corners of a closed outline from its straight sides, given in order round it: corner i lies where side i meets the next one.  -> ((x, z), ...); round them with Outline.poly(corners, radii)."""
    return tuple(meet(lines[i], lines[(i + 1) % len(lines)]) for i in range(len(lines)))


def bends(*lines, start, end):
    """Open line through straight pieces (x, z, deg): from `start` on the first one to `end` on the last one; start, end = a value of x, or ('z', value).  -> ((x, z), ...)"""
    def on(l_, v):
        x, z, d = (float(q) for q in l_)
        c, s = math.cos(math.radians(d)), math.sin(math.radians(d))
        t = (float(v[1]) - z) / s if isinstance(v, tuple) else (float(v) - x) / c
        return (x + t * c, z + t * s)
    return (on(lines[0], start), *(meet(a, b) for a, b in zip(lines[:-1], lines[1:])), on(lines[-1], end))


def ramp(line, into, r, start, n=9):
    """A straight ramp that runs on an arc of radius r into another line (a dorsal fin into the fin's leading edge): line, into = (x, z, deg); start = its first x; n points on the arc.
    -> ((x, z), ...) from the start to the point of contact on `into`"""
    c = meet(line, into)
    p, q = math.radians(float(line[2])), math.radians(float(into[2]))
    t = float(r) * math.tan(0.5 * abs(q - p))
    a, s = (c[0] - t * math.cos(p), c[1] - t * math.sin(p)), 1.0 if q > p else -1.0
    m = (a[0] - s * float(r) * math.sin(p), a[1] + s * float(r) * math.cos(p))                # centre
    arc = [p + (q - p) * i / (n - 1) for i in range(n)]
    x0 = float(start)
    return ((x0, float(line[1]) + (x0 - float(line[0])) * math.tan(p)), (0.5 * (x0 + a[0]), 0.5 * (float(line[1]) + (x0 - float(line[0])) * math.tan(p) + a[1])),
            *((m[0] + s * float(r) * math.sin(w), m[1] - s * float(r) * math.cos(w)) for w in arc))


def fair(*nodes, step=0.1):
    """Open fair curve through a few design nodes (x, value, slope in degrees), a cubic between two of them, x rising: a crown or keel line from some six numbers instead of a table of readings.
    Two pieces that meet at a corner (a windshield base) are two calls.  -> ((x, value), ...) about `step` apart, the nodes included"""
    out = []
    for (x0, a, p), (x1, b, q) in zip(nodes[:-1], nodes[1:]):
        h, m0, m1 = float(x1) - float(x0), math.tan(math.radians(float(p))), math.tan(math.radians(float(q)))
        n = max(1, int(round(h / step)))
        for i in range(n):
            t = i / n
            out.append((x0 + t * h, (2 * t ** 3 - 3 * t * t + 1) * a + (t ** 3 - 2 * t * t + t) * h * m0 + (3 * t * t - 2 * t ** 3) * b + (t ** 3 - t * t) * h * m1))
    return (*((float(x), float(v)) for x, v in out), (float(nodes[-1][0]), float(nodes[-1][1])))


def wing_from_print(mac, taper, y_break, y_tip, tip=0.0):
    """Root chord of a wing with a constant centre part out to y_break and a straight taper to y_tip (both sides alike) whose mean aerodynamic chord is `mac`: taper = tip chord / root chord; tip = extra
    span of the moulded tip at the tip chord.  -> (root chord, tip chord, area of both sides)"""
    mac, taper, a, b = float(mac), float(taper), float(y_break), float(y_tip)
    k = taper
    A = a + 0.5 * (1 + k) * (b - a) + tip * k                                             # area and its moment of one side, in root chords
    M = a + (b - a) * (1 + k + k * k) / 3 + tip * k * k
    c = mac * A / M
    return c, k * c, 2 * c * A


# ------------------------------------------------------------------------------------------------ the types' own files
def type_module(type_: str, module: str):
    """The Python file types/<type_>/<module>.py as a module (loaded once).  This is how one type uses another's functions:
    C172 = type_module('c172', 'build_type')"""
    key = f"fleet_types.{type_}.{module}"
    if key in sys.modules:
        return sys.modules[key]
    path = TYPES / type_ / f"{module}.py"
    if not path.exists():
        raise FileNotFoundError(path)
    if str(FLEET) not in sys.path:
        sys.path.insert(0, str(FLEET))
    spec = importlib.util.spec_from_file_location(key, path)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[key] = mod
    try:
        spec.loader.exec_module(mod)
    except BaseException:
        del sys.modules[key]
        raise
    return mod


def load_type(type_: str) -> TypeParams:
    """types/<type_>/params.py `P` with its facts loaded."""
    return type_module(type_, "params").P.bind(TYPES / type_)
