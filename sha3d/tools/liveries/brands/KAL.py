"""Korean Air (KAL), A321neo: the scheme introduced in March 2025. Light blue with a white belly and white tail cone, large dark blue KOREAN across the window row, dark blue
taegeuk drawn as one line on the fin. Aircraft in the older scheme (KOREAN AIR in small letters, red and blue disc) still fly.

Places measured on two photos (one per side) that were laid flat with a camera fitted to our own model.
"""
from kit import *

C = dict(blue='#4FB0E3', navy='#1F3479', white='#F3F4F4', lip='#C4C8CB')

BRAND = dict(
    code='KAL', name='Korean Air', livery='light blue, large KOREAN, dark blue line taegeuk (since March 2025)', since=2025,
    colors=dict(blue=(C['blue'], 'approx: between two photos; the paint is metallic, from sky blue in the shade to turquoise in low sun'), navy=(C['navy'], 'measured on photo: mean of two aircraft'),
                white=(C['white'], 'approx')),
    refs=[photo(193719724, 'S5A-0043', 'CC BY 4.0', 2026, 'A321neo, starboard side'), photo(191408047, 'HawkeyeUK', 'CC BY-SA 4.0', 2026, 'A321neo, port side'),
          photo(192804138, 'LMP 2001', 'CC BY-SA 4.0', 2026, 'A321neo, starboard side, in the older scheme')],
    evidence=dict(layout='measured on photo', titles='measured on photo', tail='measured on photo'),
    lettering='KOREAN and the taegeuk are our own outlines after the photos',
    unknown=['how many of the aircraft that come to Hongqiao still wear the older scheme'],
    note='the inboard side of the sharklets is light blue with the taegeuk on the aircraft; here the sharklets are white on both sides (one colour per type)',
    runtime=dict(top=C['blue'], belly=C['white'], tail=C['blue'], tail2=C['navy'], eng=C['white'], tip=C['white'], bellyLine=-0.45),
)

# KOREAN, 1317 x 207 (1 = 0.71 cm): stems, bowls and legs as closed outlines, the holes left open with the even-odd rule
KOREAN = ('M0 0 H45 V205 H0 Z M52 91 L152 0 H198 L95 92 C120 122 145 158 160 178 C172 195 183 201 198 205 H146 C118 196 92 142 52 91 Z '
          'M315 -3 C383 -3 430 40 430 102 C430 165 383 208 315 208 C247 208 200 165 200 102 C200 40 247 -3 315 -3 Z M315 24 C272 24 245 55 245 102 C245 150 272 181 315 181 C358 181 385 150 385 102 C385 55 358 24 315 24 Z '
          'M477 0 H562 C612 0 640 22 640 58 C640 88 622 108 594 116 C612 134 628 160 642 180 C652 195 660 202 667 205 H614 C594 196 572 150 545 118 H522 V205 H477 Z M522 26 V93 H548 C578 93 595 80 595 60 C595 38 578 26 550 26 Z '
          'M697 0 H837 V28 H743 V76 H823 V105 H743 V177 H837 V205 H697 Z '
          'M963 0 H995 L1068 172 C1075 190 1082 200 1090 205 H1036 L1022 158 H926 L908 205 H865 Z M976 36 L937 130 H1012 Z '
          'M1121 0 H1153 L1282 150 V0 H1317 V205 H1286 L1157 57 V205 H1121 Z')
# the taegeuk: half of its outline from the upper tip over the top, down the left side and through the middle to the lower tip (110 = 1 m on the A321neo); the other half is the same turned by 180 degrees
HALF = [(428, 273), (402, 240), (350, 202), (285, 185), (215, 200), (160, 253), (131, 325), (128, 385), (140, 424), (165, 454), (205, 470), (245, 457), (268, 425), (278, 380), (287, 350), (305, 328), (345, 314),
        (392, 330), (420, 365), (427, 404), (415, 445), (380, 489), (330, 514), (285, 517), (215, 500), (175, 478), (142, 461)]


def korean(px=620):
    return svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -4 1317 213"><path fill="{C["navy"]}" fill-rule="evenodd" d="{KOREAN}"/></svg>', px)


def taegeuk(px=900):
    a = spline(HALF, 10); b = [(570 - x, 734 - y) for x, y in a]; d = 'M' + ' L'.join(f'{x:.1f} {y:.1f}' for x, y in a + b) + ' Z'
    return svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="124 182 322 370"><path fill="{C["navy"]}" d="{d}"/></svg>', px)


def alliance(px=400):
    """the alliance mark behind the cockpit: three waves in a ring of lettering and an arc (much simplified)"""
    a = [math.radians(v) for v in (196, 173, 150, 127, 104, 81, 58)]
    let = ''.join(f'<text x="0" y="0" font-family="DejaVu Sans" font-weight="bold" font-size="15" text-anchor="middle" transform="translate({50 + 41 * math.cos(t):.1f} {50 - 41 * math.sin(t):.1f}) '
                  f'rotate({90 - math.degrees(t):.0f})">{ch}</text>' for t, ch in zip(a, 'SKYTEAM'))
    wave = ''.join(f'<path d="M{24 + d} {58 - d * 0.1:.0f} C{38 + d} {58} {44 + d} {36} {64 + d} {38}" fill="none" stroke-width="6.5" stroke="{C["navy"]}"/>' for d in (0, 7, 14))
    return svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g fill="{C["navy"]}">{let}</g>{wave}<path d="M86 34 C96 62 74 92 38 86" fill="none" stroke-width="4.5" stroke="{C["navy"]}"/></svg>', px)


# lower edge of the blue (station / length, cabin eta): mean of both sides
EDGE = [(0.0, -1.0), (0.027, -0.76), (0.043, -0.69), (0.06, -0.64), (0.082, -0.58), (0.105, -0.54), (0.15, -0.475), (0.21, -0.435), (0.26, -0.435), (0.32, -0.46), (0.38, -0.48), (0.50, -0.56), (0.647, -0.60),
        (0.683, -0.578), (0.737, -0.528), (0.774, -0.441), (0.811, -0.289), (0.84, -0.091), (0.875, 0.178), (0.908, 0.491), (0.929, 0.70), (0.942, 0.80), (0.96, 1.6), (1.0, 2.0)]


def paint(c):
    base(c, C['white']); fus = c.fuselage(); q = c.fuselage() & (np.abs(c.s - c.doors[1]) < 1.0) & (np.abs(c.y - c.winY) < 0.45 * c.H); c.detail[q] = 1.0; c.keep[q] = 0.0       # (no door ahead of the wing on these aircraft)
    c.above(c.curve(EDGE, 'cabin'), C['blue'], where=fus)
    fin_all(c, C['blue']); c.fin_decal(taegeuk(), 0.60, 0.443, 0.567, mode='text', where=c.fin_proper())
    put_title(c, korean(), 1.51 / c.H, 6.80, (0.745 - c.winY) / c.H, 16.15)
    c.decal(alliance(), 4.05, 0.72, 0.72, where=fus, s_anchor='center')
    c.engines(C['white'], lip=C['lip']); c.nacelle_decal(taegeuk(400), 0.62, 0.42, 0.24, sides='both', mode='text')
    c.tips(C['white']); c.hstab('#DADCDE'); c.pylons(C['white'])
