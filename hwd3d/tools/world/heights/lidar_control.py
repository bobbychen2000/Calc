"""Control of the datum handling: the same laser returns in the original LAZ tile (EPSG:6420 / 6360, US survey feet) and in the EPT copy
(EPSG:3857, metres), matched by GPS time, return number and flight line, both brought into the world frame -> work_heights/lidar_control.json.
usage: python3 -I lidar_control.py"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *   # noqa: F403
import fetch_lidar as FL, io, laspy
from pyproj import Transformer


def main():
    p = os.path.join(DL, 'w6090n2064.laz')
    if not os.path.exists(p): download(LAZ, p)
    box = (95.0, 365.0, 175.0, 445.0); K = {}   # around the FBO hangar in the south (roof edges, apron, parked aircraft)
    tr = Transformer.from_crs(6420, 6318, always_xy=True); out = {'laz': LAZ, 'bytes': os.path.getsize(p), 'sha256': sha256(p), 'retrieved': time.strftime('%Y-%m-%d', time.gmtime())}
    acc = []
    with laspy.open(p) as f:
        c = f.header.parse_crs(); out['crs_of_tile'] = c.name if c else None; out['points_in_tile'] = int(f.header.point_count)
        for q in f.chunk_iterator(4_000_000):
            lon, lat = tr.transform(np.asarray(q.x), np.asarray(q.y)); x, z = F.ll_to_world_np(lat, lon); m = (x > box[0]) & (x < box[2]) & (z > box[1]) & (z < box[3])
            if m.any(): acc.append(np.column_stack([np.asarray(q.gps_time)[m], np.asarray(q.return_number)[m], np.asarray(q.point_source_id)[m], x[m], z[m], np.asarray(q.z)[m] * FTUS]))
    a = np.vstack(acc)
    for k in FL.nodes(box):
        q = laspy.read(io.BytesIO(FL.get(EPT + 'ept-data/' + k + '.laz'))); x, z = FL.m2w(q.x, q.y); m = (x > box[0]) & (x < box[2]) & (z > box[1]) & (z < box[3])
        for r in np.column_stack([np.asarray(q.gps_time)[m], np.asarray(q.return_number)[m], np.asarray(q.point_source_id)[m], x[m], z[m], np.asarray(q.z)[m]]): K[(r[0], r[1], r[2])] = r[3:]
    d = np.array([K[(r[0], r[1], r[2])] - r[3:] for r in a if (r[0], r[1], r[2]) in K]); out['box_xz'] = box; out['points_original'] = len(a); out['points_ept'] = len(K); out['matched'] = len(d)
    out['ept_minus_original_m'] = {k: {'median': round(float(np.median(d[:, i])), 4), 'p1': round(float(np.percentile(d[:, i], 1)), 4), 'p99': round(float(np.percentile(d[:, i], 99)), 4)} for i, k in enumerate(('x_east', 'z_south', 'y_up'))}
    dump(os.path.join(WORK, 'lidar_control.json'), out); print(json.dumps(out, indent=1))


if __name__ == '__main__': main()
