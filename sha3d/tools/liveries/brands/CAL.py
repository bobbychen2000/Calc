"""China Airlines (CAL), A330-300: white, a blue and a dark blue wave from the nose to the wing, lilac belly, fin from lilac to white with the plum blossom, dark blue CHINA AIRLINES with the red seal.

Places measured on a port photo that was laid flat with a camera fitted to our own model.
"""
from kit import *

C = dict(white='#F6F7F8', light='#6478BE', dark='#1F2C6B', lilac='#A9A4D2', belly='#C6C3D8', ink='#2B3574', pink='#D5596C', pale='#F6DCDD', seal='#B3303A', cowl='#E6E8EC', lip='#C4C8CB', mark='#8B93A8')

BRAND = dict(
    code='CAL', name='China Airlines', livery='white, blue wave at the nose, plum blossom on the fin', since=None,
    colors=dict(white=(C['white'], 'approx'), light=(C['light'], 'measured on photo, haze taken out by eye'), dark=(C['dark'], 'measured on photo, haze taken out by eye'), lilac=(C['lilac'], 'measured on photo'),
                belly=(C['belly'], 'approx: in the shade on every photo'), ink=(C['ink'], 'measured on photo'), pink=(C['pink'], 'measured on photo, haze taken out by eye'), pale=(C['pale'], 'approx'),
                seal=(C['seal'], 'measured on photo'), cowl=(C['cowl'], 'approx'), mark=(C['mark'], 'approx')),
    refs=[photo(203974994, 'S5A-0043', 'CC BY 4.0', 2026, 'A330-300, port side'), photo(203975477, 'S5A-0043', 'CC BY 4.0', 2026, 'A330-300, port side'),
          photo(202583277, 'Benlisquare', 'CC BY-SA 4.0', 2026, 'A330-300, port side from behind')],
    evidence=dict(layout='measured on photo', titles='measured on photo', tail='measured on photo'),
    lettering='title: Alegreya Sans SC bold (OFL), nearest free face; blossom, wave and the lettering in the seal are our own drawing, the seal much simplified',
    unknown=['the starboard side: painted with the same places; whether its title is the English one was not seen'],
    runtime=dict(top=C['white'], belly=C['belly'], tail=C['lilac'], tail2=C['pink'], eng=C['cowl'], tip=C['white'], bellyLine=-0.7),
)

# the wave, (station, height) in metres on the A330-300: upper edge of the blue, edge between blue and dark blue, lower edge of the dark blue
BLUE = [(0.0, 0.62), (0.5, 1.10), (1.1, 1.12), (2.4, 0.86), (4.8, 0.28), (7.1, -0.20), (9.5, -0.67), (11.9, -1.08), (14.3, -1.39), (16.0, -1.56)]
MID = [(0.0, 0.18), (0.24, 0.10), (1.2, -0.31), (2.4, -0.55), (4.8, -0.98), (7.1, -1.31), (9.0, -1.56)]
LOW = [(0.0, -0.05), (0.3, -0.20), (1.2, -0.62), (2.4, -0.98), (4.8, -1.36), (7.1, -1.53), (9.0, -1.58)]
BELLY = [(7.0, -2.8), (9.0, -1.58), (16.0, -1.56), (25.0, -1.58), (37.9, -1.60), (43.4, -1.31), (46.7, -0.77), (50.5, 0.30), (52.9, 1.14), (55.7, 2.10), (56.4, 1.2), (57.5, -1.0), (63.7, -3.0)]
# the blossom: petals and sepals as outlines, 80 = 1 m, the middle at (955, 480)
PETALS = [('M880 490 C878 530 858 560 843 565 C800 553 750 500 733 460 C745 422 780 392 812 386 C850 392 880 440 880 490 Z', 790, 465, 95),
          ('M1020 452 C1014 402 1034 364 1084 362 C1138 364 1170 396 1168 430 C1165 478 1120 520 1085 520 C1050 510 1030 492 1020 452 Z', 1115, 425, 95),
          ('M975 545 C1000 510 1060 492 1086 520 C1100 560 1095 608 1060 640 C1030 654 1000 648 985 620 C975 600 970 570 975 545 Z', 1050, 600, 85),
          ('M960 545 C976 580 975 620 930 655 C890 670 840 660 815 620 C806 582 840 556 880 545 C910 536 940 526 960 545 Z', 870, 620, 90),
          ('M955 442 C900 442 866 382 865 335 C870 296 905 273 965 273 C1020 275 1046 310 1040 350 C1035 402 1005 442 955 442 Z', 955, 345, 92)]
SEPALS = 'M795 552 L822 556 L833 580 L826 606 L802 594 Z M1092 536 L1124 542 L1129 562 L1100 595 L1088 574 Z M948 620 L988 624 L990 640 L986 674 L964 664 L944 645 Z'
DOTS = [(905, 430), (957, 418), (1012, 438), (1045, 486), (1025, 537), (976, 547), (920, 564), (871, 524), (861, 470)]


def blossom(px=1100):
    defs = body = ''
    for k, (d, x, y, r) in enumerate(PETALS):
        mid = C['pink']; ex, ey = (x, y) if k == 4 else (955 + (x - 955) * 0.35, 480 + (y - 480) * 0.35); R = r if k == 4 else 172
        stops = f'<stop offset="0" stop-color="{mid}"/><stop offset="0.45" stop-color="#E08A97"/><stop offset="0.95" stop-color="{C["pale"]}"/>' if k == 4 else f'<stop offset="0.25" stop-color="#FBF3F1"/><stop offset="0.55" stop-color="{C["pale"]}"/><stop offset="0.95" stop-color="{mid}"/>'
        defs += f'<radialGradient id="g{k}" gradientUnits="userSpaceOnUse" cx="{ex:.0f}" cy="{ey:.0f}" r="{R}">{stops}</radialGradient>'; body += f'<path d="{d}" fill="url(#g{k})" stroke="{C["pink"]}" stroke-width="5"/>'
    core = '<ellipse cx="955" cy="487" rx="72" ry="62" fill="#FBF3F1"/>'
    lines = ''.join(f'<path d="M{955 + (x - 955) * 0.22:.0f} {483 + (y - 483) * 0.22:.0f} L{955 + (x - 955) * 0.62:.0f} {483 + (y - 483) * 0.62:.0f}" stroke="#7E2230" stroke-width="5"/>' for x, y in DOTS)
    dots = ''.join(f'<ellipse cx="{x}" cy="{y}" rx="12" ry="15" fill="#A8262F"/>' for x, y in DOTS)
    return svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="728 268 446 410"><defs>{defs}</defs>{body}{core}{lines}{dots}<path d="{SEPALS}" fill="#BF2F33"/></svg>', px)


def seal(px=500):
    """the red oval with the airline's two characters in seal script, reduced to a few white strokes"""
    s = 'M26 22 H54 M40 12 V44 M22 34 H58 M28 46 H52 M40 46 V66 M22 56 H58 M24 78 V122 M24 78 H38 V122 M24 98 H38 M46 80 H60 M53 72 V84 M48 92 H58 V104 C58 114 62 118 62 122 M48 92 V122'
    return svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 134"><ellipse cx="40" cy="67" rx="38" ry="65" fill="{C["seal"]}"/><path d="{s}" fill="none" stroke="#FFFFFF" stroke-width="4.6" stroke-linecap="round"/></svg>', px)


def alliance(px=400, color=C['mark']):
    a = [math.radians(v) for v in (196, 173, 150, 127, 104, 81, 58)]
    let = ''.join(f'<text x="0" y="0" font-family="DejaVu Sans" font-weight="bold" font-size="15" text-anchor="middle" transform="translate({50 + 41 * math.cos(t):.1f} {50 - 41 * math.sin(t):.1f}) '
                  f'rotate({90 - math.degrees(t):.0f})">{ch}</text>' for t, ch in zip(a, 'SKYTEAM'))
    wave = ''.join(f'<path d="M{24 + d} {58 - d * 0.1:.0f} C{38 + d} {58} {44 + d} {36} {64 + d} {38}" fill="none" stroke-width="6.5" stroke="{color}"/>' for d in (0, 7, 14))
    return svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g fill="{color}">{let}</g>{wave}<path d="M86 34 C96 62 74 92 38 86" fill="none" stroke-width="4.5" stroke="{color}"/></svg>', px)


def paint(c):
    base(c, C['white']); fus = c.fuselage(); line = lambda P: np.interp(c.s, [p[0] for p in P], [p[1] for p in P])
    c.paint(c.aa(c.y - line(BELLY)) * (c.s > 7.0), C['belly'], where=fus)
    c.paint(c.aa(c.y - line(BLUE)) * c.aa(line(MID) - c.y) * (c.s < 16.0), C['light'], where=fus); c.paint(c.aa(c.y - line(MID)) * c.aa(line(LOW) - c.y) * (c.s < 9.0), C['dark'], where=fus)
    c.gradient([(0.0, C['lilac']), (0.12, C['lilac']), (0.50, C['white'])], c.fv, where=c.fin_proper())
    c.decal(blossom(), 57.88, 6.43, 5.12, mode='mirror', where=c.fin_proper(), s_anchor='center')
    put_title(c, text_image('CHINA AIRLINES', font('Alegreya Sans SC', 700), 420, C['ink'], spacing=0.04), 0.86 / c.H, 19.06, (1.73 - c.winY) / c.H, 28.94)
    c.decal(seal(), 29.40, 1.75, 0.90, where=fus, s_anchor='center'); c.decal(alliance(), 3.8, 1.2, 0.80, where=fus, s_anchor='center')
    c.engines(C['cowl'], lip=C['lip']); c.hstab('#DADCDE'); c.pylons(C['cowl']); c.paint(((c.part == 'gdoor') & (np.abs(c.z) < 2.95)) * 1.0, C['belly'])    # (the outer gear doors belong to the wing)
    t = c.part == 'tip'; y0, y1 = np.percentile(c.y[t], 2), c.y[t].max(); v = (c.y - y0) / (y1 - y0)                 # winglets: dark blue, blue, white from below
    c.paint(t * 1.0, C['white']); c.paint(t * (v < 0.62), C['light']); c.paint(t * (v < 0.36), C['dark'])
