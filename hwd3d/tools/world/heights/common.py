"""Shared paths, sources and helpers of the height tools (hwd3d/tools/world/heights/).

Source survey: USGS 3DEP lidar project CA_AlamedaCounty_2021_B21, work unit CA_AlamedaCo_2_2021 (US public domain). It is the only
newer survey with points over the field (checked 2026-12-25: TNM product list and the EPT hierarchy of every CA project of
usgs-lidar-public; CA_CaliforniaGaps_3_B23 of 2023 and CA_AlamedaCo_1/3_2021 have no point near the ARP).
Horizontal: NAD83(2011) / California zone 3 (ftUS) = EPSG:6420. Vertical: NAVD88 height (ftUS) = EPSG:6360, GEOID18.
Both are stated in the FGDC metadata of the tiles and in the USGS validation report of the work unit (2022-04-07). The points are read
from the EPT copy on S3 (the original LAZ host gives some 0.1 MB/s): its EPSG:3857 metres come from the NAD83(2011) latitudes and
longitudes with a null datum shift. lidar_control.py proves that on one original tile, point by point.

World frame: ltp-nad83-2011-hwd (tools/common/hwd_frame.py): x east, z south, y = NAVD 88 height, metres. The survey is in the same
datum as the frame, so no shift is applied anywhere.

Run every script with the interpreter of the local environment (numpy scipy shapely pillow laspy lazrs pyproj rasterio pyogrio):
  hwd3d/out/phase4/pyenv_heights/bin/python3 -I hwd3d/tools/world/heights/<script>.py
Order: fetch_lidar, lidar_control, rasters, ground, buildings, doors, objects, sun_naip, around, terrain, shore, checks, write_readme.
The whole run takes about half an hour and 1 GB of disk; out/phase4/work_heights/ can be deleted afterwards.
"""
import hashlib, json, math, os, sys, time, urllib.error, urllib.request
import numpy as np

HWD = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..'))   # hwd3d/
sys.path.insert(0, os.path.join(HWD, 'tools', 'common'))
import hwd_frame as F                                              # noqa: E402

P4 = os.path.join(HWD, 'out', 'phase4')
OUT = os.path.join(P4, 'heights')                # results for the builders
WORK = os.path.join(P4, 'work_heights')          # point cells, rasters, check pictures
DL = os.path.join(P4, 'dl', 'heights')           # raw downloads (deleted after the extract)
for _d in (OUT, WORK, DL):
    os.makedirs(_d, exist_ok=True)

FTUS = 1200 / 3937                               # US survey foot in metres (EPSG:9003)
EPT = 'https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_AlamedaCo_2_2021/'      # the survey's points as Entwine point tiles
LAZ = ('https://rockyweb.usgs.gov/vdelivery/Datasets/Staged/Elevation/LPC/Projects/CA_AlamedaCounty_2021_B21/'
       'CA_AlamedaCo_2_2021/LAZ/USGS_LPC_CA_AlamedaCounty_2021_B21_w6090n2064.laz')       # one original tile: control of the datum handling
# window of the point extract, world metres: site.rect of js/world/site.js (-890..900, -820..680) and at least 60 m around it
WIN = (-960.0, -900.0, 980.0, 745.0)             # x0, z0, x1, z1
CELL = 250.0                                     # size of a point cell (m)
UA = {'User-Agent': 'python-urllib (height data tools)'}


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''):
            h.update(b)
    return h.hexdigest()


def download(url, path, tries=5):
    """plain download; waits politely on 429 / 5xx, stops on any other refusal"""
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=180) as r, open(path + '.part', 'wb') as f:
                n = int(r.headers.get('Content-Length') or 0); m = 0
                for b in iter(lambda: r.read(1 << 20), b''):
                    f.write(b); m += len(b)
            if n and m != n: raise OSError(f'short read {m} of {n}')
            os.replace(path + '.part', path)
            return path
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504): raise
            time.sleep(20 * (k + 1))
        except OSError:
            time.sleep(5 * (k + 1))
    raise SystemExit('download failed: ' + url)


def cell_name(i, j): return os.path.join(WORK, 'pts', f'c_{i}_{j}.npz')


def load_points(x0, z0, x1, z1):
    """points of the extract inside a box -> dict of arrays x, z, y (m), cls, ret, nret, inten, src (flight line index)"""
    R = {k: [] for k in ('x', 'z', 'y', 'cls', 'ret', 'nret', 'inten', 'src')}
    for i in range(int(np.floor(x0 / CELL)), int(np.floor((x1 - 1e-9) / CELL)) + 1):
        for j in range(int(np.floor(z0 / CELL)), int(np.floor((z1 - 1e-9) / CELL)) + 1):
            p = cell_name(i, j)
            if not os.path.exists(p): continue
            d = np.load(p)
            x = d['x'] * 0.005 + i * CELL; z = d['z'] * 0.005 + j * CELL
            m = (x >= x0) & (x < x1) & (z >= z0) & (z < z1)
            if not m.any(): continue
            R['x'].append(x[m]); R['z'].append(z[m]); R['y'].append(d['y'][m] * 0.005)
            R['cls'].append(d['cls'][m]); R['ret'].append(d['rn'][m] >> 4); R['nret'].append(d['rn'][m] & 15)
            R['inten'].append(d['inten'][m]); R['src'].append(d['src'][m])
    return {k: (np.concatenate(v) if v else np.zeros(0)) for k, v in R.items()}


def tidy(o):
    """src fields hold only obs or inf; whatever else was said goes into <field>_note. A mixed statement counts as inf."""
    if isinstance(o, list): return [tidy(v) for v in o]
    if not isinstance(o, dict): return o
    r = {}
    for k, v in o.items():
        if (k == 'src' or k.endswith('_src')) and isinstance(v, str) and v not in ('obs', 'inf'): r[k] = 'inf' if v.startswith('inf') or ', inf ' in v or '; inf ' in v else 'obs'; r[k + '_note'] = v
        else: r[k] = tidy(v)
    return r


def dump(path, obj, **kw):
    with open(path, 'w') as f:
        json.dump(tidy(obj), f, **({'indent': 1} | kw)); f.write('\n')
