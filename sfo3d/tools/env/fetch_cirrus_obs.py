#!/usr/bin/env python3
"""Observations of the high cloud over SFO on 8 Nov 2026 (both films, 20:46-21:26Z): downloads them into refs/cache/ (not committed) and
prints the few numbers of data/sfo_upper_air.js. GOES-18 ABI Level 2 products of the NOAA open-data bucket noaa-goes18 (U.S.
Government work, public domain) and the Oakland radiosonde (72493) from the Iowa Environmental Mesonet's archive.

  python3 tools/env/fetch_cirrus_obs.py            needs numpy, h5py (pip install h5py); about 450 MB of downloads
"""
import hashlib, json, os, pathlib, re, urllib.request
import numpy as np, h5py

ROOT = pathlib.Path(__file__).resolve().parents[2] / 'refs' / 'cache' / 'goes18'; ROOT.mkdir(parents=True, exist_ok=True)
B, UA = 'https://noaa-goes18.s3.amazonaws.com/', {'User-Agent': 'python-urllib (data fetch script)'}
RAOB = 'https://mesonet.agron.iastate.edu/json/raob.py?ts=%s&station=KOAK'
LAT, LON, HT = 37.6189, -122.375, 10000.0      # samples at the height of the ice cloud (parallax)
get = lambda u: urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=180).read()
USED = set()
ls = lambda p: re.findall(r'<Key>([^<]+)</Key>', get(B + '?list-type=2&max-keys=1000&prefix=' + p).decode())


def fetch(product, day, hour, minutes):
    """files of one product whose scan starts in the given minutes"""
    out = []
    for mi in minutes:
        have = sorted(ROOT.glob(f'OR_ABI-L2-{product}*_s2026{day}{hour}{mi}*.nc'))
        if not have:
            for k in ls(f'ABI-L2-{product.split("-M6")[0]}/2026/{day}/{hour}/OR_ABI-L2-{product}'):
                if f'_s2026{day}{hour}{mi}' in k: (ROOT / os.path.basename(k)).write_bytes(get(B + k))
            have = sorted(ROOT.glob(f'OR_ABI-L2-{product}*_s2026{day}{hour}{mi}*.nc'))
        out += have
    USED.update(out)
    return out


def window(path, var, km, h, step=1.0):
    """nearest pixel on a grid of `step` km around SFO: values, distance (km)"""
    f = h5py.File(path); p = f['goes_imager_projection'].attrs; one = lambda k: float(np.ravel(p[k])[0])
    a, b, H, lon0 = one('semi_major_axis'), one('semi_minor_axis'), one('perspective_point_height'), np.radians(one('longitude_of_projection_origin'))
    ax = lambda v: f[v][:] * float(np.ravel(f[v].attrs['scale_factor'])[0]) + float(np.ravel(f[v].attrs['add_offset'])[0]); x, y = ax('x'), ax('y')
    g = np.arange(-km, km + .01, step); E, N = np.meshgrid(g, g); la = np.radians(LAT + N / 110.99); lo = np.radians(LON + E / (111.32 * np.cos(np.radians(LAT))))
    e2 = (a * a - b * b) / (a * a); pc = np.arctan(b * b / (a * a) * np.tan(la)); rc = b / np.sqrt(1 - e2 * np.cos(pc) ** 2) + h
    sx = H + a - rc * np.cos(pc) * np.cos(lo - lon0); sy = -rc * np.cos(pc) * np.sin(lo - lon0); sz = rc * np.sin(pc)
    X, Y = np.arcsin(-sy / np.sqrt(sx ** 2 + sy ** 2 + sz ** 2)), np.arctan(sz / sx)
    i = np.clip(np.round((X - x[0]) / (x[1] - x[0])).astype(int), 0, len(x) - 1); j = np.clip(np.round((Y - y[0]) / (y[1] - y[0])).astype(int), 0, len(y) - 1)
    d = f[var]; raw = d[:]; fv = np.array(d.attrs.get('_FillValue'))
    if d.attrs.get('_Unsigned') is not None and raw.dtype.kind == 'i': raw = raw.view(raw.dtype.str.replace('i', 'u')); fv = fv.view(raw.dtype)
    v = raw.astype(float); v[raw == np.ravel(fv)[0]] = np.nan
    if 'scale_factor' in d.attrs: v = v * float(np.ravel(d.attrs['scale_factor'])[0]) + float(np.ravel(d.attrs['add_offset'])[0])
    return v[j, i], np.hypot(E, N)


# ---- optical depth and cloud mask, 5-minute scans
rows = []
for hr, mins in (('20', ('46', '51', '56')), ('21', ('01', '06', '11', '16', '21', '26'))):
    for c, m in zip(fetch('CODC', 312, hr, mins), fetch('ACMC', 312, hr, mins)):
        tau, R = window(c, 'COD', 60, HT); mask, _ = window(m, 'BCM', 60, HT); q = tau[(R < 40) & np.isfinite(tau)]; inc = q[q > 0]
        rows.append((np.nanmean(mask[R < 20]), np.nanmean(mask[R < 40]), q.mean(), inc.mean(), *np.percentile(inc, [25, 50, 75, 95])))
        print(re.search(r'_s2026312(\d{4})', str(c)).group(1) + 'Z  cloud mask r<20 / 40 km %.2f %.2f   optical depth r<40 km: area mean %.2f, in cloud %.2f (25/50/75/95 %%: %.2f %.2f %.2f %.2f)' % rows[-1])
A = np.mean(rows, 0); print('mean of the scans                          ', np.round(A, 2))
cover = 0.704   # own cover of the reported BKN200 (js/env/state.js)
print('TAU_AREA = %.2f   TAU_IN = %.2f (TAU_AREA / %.3f)' % (A[2], A[2] / cover, cover))
# ---- surface irradiance against the clear days around it (same time of day)
ghi = {}
for day in (303, 305, 308, 309, 314, 315, 312):
    v, R = window(fetch('DSRF', day, '21', ('10',))[0], 'DSR', 40, 0, 2.0); ghi[day] = float(np.nanmedian(v[R < 6]))
clear = [d for d in ghi if d != 312]; fit = np.polyval(np.polyfit(clear, [ghi[d] for d in clear], 1), 312)
print('surface irradiance 21:10Z within 6 km (W/m2):', ghi, '| clear-day line at day 312: %.0f | KC_OBS = %.3f' % (fit, ghi[312] / fit))
# ---- wind where the sounding is close to ice saturation (the layer that can carry cirrus)
for ts in ('202611081200', '202611090000'):
    p = ROOT.parent / f'raob_koak_{ts}.json'
    if not p.exists(): p.write_bytes(get(RAOB % ts))
    prof = json.loads(p.read_text())['profiles'][0]['profile']; lev = [l for l in prof if l.get('hght') and l.get('tmpc') is not None and l.get('dwpc') is not None and l['hght'] > 6000]
    es = lambda t, a, c: 6.112 * np.exp(a * t / (c + t)); ice = [l for l in lev if es(l['dwpc'], 17.62, 243.12) / es(l['tmpc'], 22.46, 272.62) > 0.9 and l['hght'] < 13000]; w = [l for l in ice if l.get('sknt') is not None and l.get('drct') is not None]
    if not w: print(ts, 'no layer near ice saturation'); continue
    u = np.mean([-l['sknt'] * np.sin(np.radians(l['drct'])) for l in w]); v = np.mean([-l['sknt'] * np.cos(np.radians(l['drct'])) for l in w])
    print('%s  near ice saturation %.0f-%.0f m, %.0f..%.0f C, wind from %.0f deg, %.1f m/s' % (ts, ice[0]['hght'], ice[-1]['hght'], ice[0]['tmpc'], ice[-1]['tmpc'], (np.degrees(np.arctan2(-u, -v)) + 360) % 360, np.hypot(u, v) * .514444))
h = hashlib.sha256()
for f in sorted(USED, key=lambda q: q.name): s = hashlib.sha256(f.read_bytes()).hexdigest(); h.update((f.name + ' ' + s + '\n').encode()); print(s, f.name)
print('list of the %d files used' % len(USED), h.hexdigest())
