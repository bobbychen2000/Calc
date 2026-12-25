"""Copies of the two fact files that the building tools read: out/phase4/ (local) -> data/buildings/facts_laser.json, facts_doors.json (committed).

Only what the builders use is kept: no old outlines, no working notes, no words about recorded aircraft. Every `src` becomes 'obs' or 'inf',
its words go to `src_note`. The fact files were made by tools/world/heights/ (laser survey) and by hand from named sources (docs/phase4_design.md 5).
usage: python3 -I trim_facts.py"""
import json, os, re
HWD = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
P4, OUT = os.path.join(HWD, 'out', 'phase4'), os.path.join(HWD, 'data', 'buildings')
DROP = {'mapped_outline', 'height_in_app_2026_12', 'outline_iou', 'outline_kind', 'points', 'median_abs_residual', 'class_by_measure', 'share_of_outline', 'roofmarks', 'note_for_app'}
ODBL = 'OpenStreetMap ids and names: (c) OpenStreetMap contributors, ODbL 1.0, https://opendatacommons.org/licenses/odbl/1-0/'


def clean(v):
    if isinstance(v, list): return [clean(x) for x in v]
    if not isinstance(v, dict): return v
    o = {}
    for k, x in v.items():
        if k in DROP: continue
        if (k == 'src' or k.endswith('_src')) and isinstance(x, str) and x not in ('obs', 'inf'):
            o[k] = 'inf' if re.match(r'\s*inf', x) else 'obs'; o[k + '_note'] = x; continue
        if k in ('evidence', 'note') and isinstance(x, str):   # words about recorded traffic stay out of the repository
            x = '; '.join(p.strip() for p in re.split(r'[;]', x) if not re.search(r'record|signal|traffic|aircraft stand|parked aircraft', p)).strip()
            if not x: continue
        o[k] = clean(x)
    return o


def dump(name, d):
    os.makedirs(OUT, exist_ok=True); s = json.dumps(d, ensure_ascii=False, separators=(',', ':'))
    s = re.sub(r'\},\{"id"', '},\n{"id"', s); p = os.path.join(OUT, name); open(p, 'w', encoding='utf-8').write(s + '\n'); print(name, os.path.getsize(p))


def main():
    L = json.load(open(os.path.join(P4, 'heights', 'buildings_lidar.json'))); O = json.load(open(os.path.join(P4, 'heights', 'objects_lidar.json')))
    dump('facts_laser.json', clean({'what': 'Heights, outlines and roofs of the buildings and the tower, measured in the laser survey of the USGS (3DEP, CA_AlamedaCo_2_2021, flown August 2019). Places are in the frame of the survey: add +0.205 m in x and -0.055 m in z for the FAA frame of the app.',
                                    'licence': 'US public domain (USGS 3DEP). ' + ODBL, 'made_by': 'tools/world/heights/, trimmed by tools/buildings/trim_facts.py', 'frame': L['frame'], 'survey': L['survey'], 'heights': L['heights'], 'part': L['part'],
                                    'buildings': L['buildings'], 'rebuilt_after_survey': L['rebuilt_after_survey'], 'tower': O['tower'], 'terminal': O['terminal'], 'fuel_places': O['fuel_places']}))
    B = json.load(open(os.path.join(P4, 'facts_buildings.json'))); keep = {k: B[k] for k in ('frame', 'src_legend', 'colours_srgb', 'buildings', 'gone', 'other', 'fuel', 'walkways', 'fire_training_campus')}
    dump('facts_doors.json', clean({'what': 'Door sides, bays, kinds, sizes, use and colours of the buildings: read in the papers of the City of Hayward and on company pages, seen on NAIP 2022 and 2024, on Sentinel-2 pictures and on openly licensed photographs. Not in the frame of the laser survey: no shift.',
                                    'licence': 'Own readings; USDA NAIP is public domain; contains modified Copernicus Sentinel data 2024 to 2026. ' + ODBL, 'made_by': 'read by hand on 2026-12-25 (docs/phase4_airport.md), trimmed by tools/buildings/trim_facts.py', **keep}))


if __name__ == '__main__': main()
