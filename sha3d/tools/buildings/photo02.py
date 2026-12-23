"""Places and heights of what photo 02 shows of Terminal 1 (docs/phase1/photos_credits.md: "202309 Terminal 1 of Shanghai Hongqiao Airport.jpg", MNXANL, CC BY-SA 4.0,
seen here only as the 1280 px strip of docs/phase2/buildings_compare_t1.png, rows from its upper edge; nothing is traced or stored).

    python3 -I sha3d/tools/buildings/photo02.py

Camera: on the axis of RWY 18L/36R, 4 m above the ground [inf], bearing 97.8 deg, focal length 922 px (jobs/buildings.mjs view p02: matched on the tower and the north end of the
concourse). New against B3 (tools/photos/t1_photo_ratio.py): the photograph leans 0.38 deg to the right, read off the straight roof line of the concourse (4.1 px over 615 px after the
perspective is taken out), so the horizon runs from row 114.4 at px 512 downwards to the right. A point gives (z, height) once its distance is assumed (x, metres east).
Check: tower top 44.7 m (AIP (mirror) 44.5). Reading error 1 px = 0.5 m at the front, 0.6 m at the hall; the assumed x moves a height by 0.4 m per 10 m."""
import math

EYE, F, BEARING, HORIZON, ROLL = (-6.0, 130.0, 4.0), 922.0, 97.8, (512.0, 114.4), 0.0066


def at(px, row, x):
    """image column and row, distance east -> (z, height above the ground)"""
    b = math.radians(BEARING - 90) + math.atan((px - 640) / F); dx = x - EYE[0]; dz = dx * math.tan(b)
    depth = dx * math.cos(math.radians(BEARING - 90)) + dz * math.sin(math.radians(BEARING - 90))
    return EYE[1] + dz, EYE[2] + (HORIZON[1] + ROLL * (px - HORIZON[0]) - row) * depth / F


ROWS = [('tower top', 512, 39.5, 499.8), ('concourse roof at z 91', 435, 102.2, 461), ('concourse roof at the hall', 685, 102.5, 469), ('windows, upper edge', 685, 111, 469), ('windows, lower edge', 685, 115, 469),
        ('set-back tier', 685, 97.5, 500), ('hall: glass, north end', 635, 83.8, 530), ('hall: glass, south end', 772.5, 83.8, 532), ('hall: top of the fascia', 697.5, 79.4, 531), ('hall: foot of the glass', 697.5, 97.5, 531),
        ('letters, upper edge at the north end', 689.4, 72.5, 531), ('letters, south end', 755, 81.9, 531), ('north wedge, west end, north corner', 588.8, 89.4, 505), ('north wedge, west end, south corner', 606.9, 89.4, 505),
        ('north wedge, far end', 646.9, 78.1, 552), ('south wedge, west end, north corner', 800, 90, 507), ('south wedge, west end, south corner', 825, 90, 507), ('south wedge, far end', 767.5, 77.5, 553),
        ('grey block, north end', 357.5, 77.5, 553), ('grey block, south end', 460, 74.5, 553), ('white block, north end', 461.2, 83.8, 523), ('white block, south end', 504.5, 82.5, 523), ('its upper floor', 472.5, 78.8, 526),
        ('sloping roof, low end', 520, 90, 536), ('sloping roof, high end', 548.8, 79, 536), ('banded block, south end', 582.5, 83, 538), ('dark glass building, north end', 530.8, 63.8, 600), ('dark glass building, south end', 633.8, 65, 580),
        ('upper storey with windows, north end', 280, 90, 471), ('  its south end', 333.8, 91.2, 472), ('long storey, north end', 842.5, 95.5, 482), ('long storey, south end', 992.5, 97, 486), ('box with a slot, north end', 1006.2, 94, 479)]
if __name__ == '__main__':
    for name, px, row, x in ROWS:
        z, h = at(px, row, x); print(f'{name:40s} px {px:6.1f} row {row:5.1f} x {x:5.1f} -> z {z:6.1f}  height {h:5.1f} m')
