"""Asiana Airlines (AAR), A321neo: white body with a beige underside, grey ASIANA AIRLINES below the windows, aft body and fin in beige, red, orange, violet, blue and yellow (since 2006).

Places measured on a starboard photo that was laid flat with a camera fitted to our own model. The airline is becoming part of Korean Air; its own scheme still flew in June 2026.
"""
from kit import *

C = dict(white='#F4F3F5', beige='#C5B6AF', red='#DA4A5C', orange='#EC5D48', violet='#61409A', blue='#362E84', yellow='#F4D252', ink='#55565A', lip='#C4C8CB')

BRAND = dict(
    code='AAR', name='Asiana Airlines', livery='white and beige, aft body and fin in coloured bands', since=2006,
    colors=dict(white=(C['white'], 'approx'), beige=(C['beige'], 'measured on photo'), red=(C['red'], 'measured on photo'), orange=(C['orange'], 'measured on photo'), violet=(C['violet'], 'measured on photo'),
                blue=(C['blue'], 'measured on photo'), yellow=(C['yellow'], 'measured on photo'), ink=(C['ink'], 'measured on photo')),
    refs=[photo(193360492, 'S5A-0043', 'CC BY 4.0', 2026, 'A321neo, starboard side'), photo(193336795, 'S5A-0043', 'CC BY 4.0', 2026, 'A321neo, starboard side'),
          photo(193364773, 'S5A-0043', 'CC BY 4.0', 2026, 'A321neo, starboard side from ahead')],
    evidence=dict(layout='measured on photo', titles='measured on photo', tail='measured on photo',
                  pages='the port side was looked at on Commons page 173690530 (CC BY-SA 4.0, 2025); its photographer stands there: the user name has the form of an aircraft registration'),
    lettering='title: Barlow semi bold (OFL), nearest free face; bands, flag and star are our own shapes',
    unknown=['the port side in detail: seen on one photo from below, title and bands lie as on the starboard side'],
    note='the sharklets are banded like the fin on the aircraft; here they are red (one colour per type). The dark surround of the cockpit windows and the small mark of a children\'s charity are left out',
    runtime=dict(top=C['white'], belly=C['beige'], tail=C['red'], tail2=C['yellow'], eng=C['white'], tip=C['red'], bellyLine=-0.85),
)

# where each colour of the aft body begins: (height, station) in metres on the A321neo, from the top down; the colour covers everything aft of its line
BEIGE = [(2.6, 37.0), (2.19, 36.27), (1.87, 35.47), (1.38, 34.5), (0.90, 33.21), (0.58, 32.24), (0.17, 30.79), (-0.15, 29.18), (-0.34, 28.2), (-0.70, 25.5), (-1.10, 22.0), (-1.45, 17.0), (-1.70, 11.0), (-1.90, 7.0), (-2.15, 4.5)]
RED = [(2.6, 37.4), (2.19, 36.76), (1.71, 36.11), (0.98, 34.98), (0.09, 33.53), (-0.55, 32.24), (-1.28, 30.79), (-1.89, 29.5), (-2.2, 28.8)]
ORANGE = [(2.6, 38.6), (2.19, 38.29), (1.63, 37.89), (0.74, 37.24), (-0.07, 36.44), (-0.55, 35.95), (-1.28, 35.47), (-2.0, 34.9)]
VIOLET = [(2.6, 40.2), (1.95, 39.71), (1.06, 39.02), (0.25, 38.21), (-0.55, 37.4), (-1.20, 36.03), (-1.8, 34.8)]
BLUE = [(2.6, 40.2), (1.95, 39.71), (1.06, 39.47), (0.17, 39.02), (-0.55, 38.21), (-1.08, 36.76), (-1.6, 35.2)]
# the fin, (station, height) in metres; the lines run out beyond its edges
FRONT = [(40.79, 7.4), (40.75, 6.4), (40.70, 5.75), (40.61, 5.11), (40.45, 4.38), (40.44, 4.29), (40.23, 3.56), (39.98, 2.75), (39.77, 1.95)]            # beige and yellow | red and orange
TOPY = [(40.44, 4.29), (40.86, 4.75), (41.77, 5.43), (42.68, 6.09), (43.47, 6.59), (44.6, 7.3)]                                                          # beige | yellow
LOWY = [(39.77, 1.95), (40.41, 2.47), (41.14, 2.93), (41.95, 3.36), (42.77, 3.80), (44.6, 4.8)]                                                          # yellow | blue
REDO = [(40.44, 4.29), (39.95, 3.88), (39.41, 3.34), (38.86, 2.79), (38.41, 2.25), (38.2, 1.9), (38.0, 1.2)]                                             # red | orange


def flag(px=300):
    """the Korean flag: red and blue disc and four groups of bars (simplified)"""
    im = Image.new('RGBA', (450, 300), (255, 255, 255, 255)); d = ImageDraw.Draw(im); r, b = (205, 46, 58, 255), (30, 60, 130, 255)
    d.pieslice([150, 75, 300, 225], 150, 330, fill=r); d.pieslice([150, 75, 300, 225], 330, 510, fill=b); d.ellipse([157, 92, 232, 167], fill=r); d.ellipse([218, 133, 293, 208], fill=b)
    for x, y, a in ((95, 70, -34), (355, 230, -34), (355, 70, 34), (95, 230, 34)):
        g = Image.new('RGBA', (80, 80), (0, 0, 0, 0)); e = ImageDraw.Draw(g); [e.rectangle([26 + 11 * k, 12, 32 + 11 * k, 68], fill=(30, 30, 30, 255)) for k in range(3)]; g = g.rotate(-a, Image.BICUBIC); im.alpha_composite(g, (x - 40, y - 40))
    return im


def alliance(px=300):
    dart = ''.join(f'<path transform="rotate({72 * k + 8})" d="M0 -48 L15 -16 L0 -21 L-15 -16 Z" fill="{C["ink"]}"/>' for k in range(5))
    return svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-50 -50 100 100">{dart}</svg>', px)


def paint(c):
    base(c, C['white']); fus = c.fuselage(); q = fus & (np.abs(c.s - c.doors[1]) < 1.0) & (np.abs(c.y - c.winY) < 0.45 * c.H); c.detail[q] = 1.0; c.keep[q] = 0.0            # (no door ahead of the wing)
    for line, col in ((BEIGE, 'beige'), (RED, 'red'), (ORANGE, 'orange'), (VIOLET, 'violet'), (BLUE, 'blue')):
        p = np.array(sorted(line)); c.paint(c.aa((np.interp(c.y, p[:, 0], p[:, 1]) - c.s) * 0.75), C[col], where=fus)
    f = c.fin_proper(); c.paint((c.finzone() & ~f & ~fus).astype(float), C['beige']); c.paint(f.astype(float), C['red'])
    c.poly(FRONT[:6] + TOPY + [(46, 9), (40.9, 9)], C['beige'], 'abs', where=f)
    c.poly(FRONT[4:] + [(39.77, 1.0), (38.0, 1.0)] + REDO[::-1], C['orange'], 'abs', where=f)
    c.poly(FRONT[5:] + LOWY + TOPY[::-1], C['yellow'], 'abs', where=f); c.poly(LOWY + [(46, 4), (46, 1.0), (39.77, 1.0)], C['blue'], 'abs', where=f)
    c.decal(flag(), 39.5, 2.75, 0.53, mode='text', where=f, s_anchor='center')
    put_title(c, text_image('ASIANA AIRLINES', font('Barlow', 600), 420, C['ink'], spacing=0.03, stroke=6), 0.56 / c.H, 7.02, (0.11 - c.winY) / c.H, 13.25)
    c.decal(alliance(), 4.05, 0.70, 0.50, where=fus, s_anchor='center')
    c.engines(C['white'], lip=C['lip']); c.tips(C['white']); c.hstab('#DADCDE'); c.pylons(C['white']); c.gear_doors(C['beige'])
