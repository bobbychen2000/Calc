"""EVA Air (EVA), A330-300: white above an orange line, very dark green below it, green tail and fin with the orange and white globe and the green star, green EVA AIR (since 2015).

Places measured on a port photo that was laid flat with a camera fitted to our own model; the starboard photo shows the same scheme.
"""
from kit import *

C = dict(white='#F6F7F8', green='#1E8A44', dark='#12382B', orange='#D9531E', cowl='#EEF0F1', lip='#C4C8CB', grey='#7C868E')

BRAND = dict(
    code='EVA', name='EVA Air', livery='white, dark green belly with an orange line, green tail with the globe', since=2015, types=['A333'],
    colors=dict(white=(C['white'], 'approx'), green=(C['green'], 'measured on photo'), dark=(C['dark'], 'approx: the belly lies in the shade on both photos and looks almost black there'),
                orange=(C['orange'], 'measured on photo'), cowl=(C['cowl'], 'approx'), grey=(C['grey'], 'approx')),
    refs=[photo(203975336, 'S5A-0043', 'CC BY 4.0', 2026, 'A330-300, port side'), photo(204366843, 'S5A-0043', 'CC BY 4.0', 2026, 'A330-300, starboard side')],
    evidence=dict(layout='measured on photo', titles='measured on photo', tail='measured on photo'),
    lettering='EVA AIR, globe and star are our own outlines after the photo',
    unknown=['the exact tone of the dark green belly'],
    note='aircraft with cartoon figures also fly; they are special schemes and not painted',
    runtime=dict(top=C['white'], belly=C['dark'], tail=C['green'], tail2=C['white'], eng=C['cowl'], tip=C['green'], bellyLine=-0.45),
)

# the title, 667 x 70 (70 = 1 m): E V A A i R, the I with a dot
TITLE = ('M5 0 H102 L100 15 H44 L43 27 H97 L96 41 H42 L40 54 H100 L99 70 H0 Z M118 0 H160 L184 44 L200 0 H235 L200 70 H162 Z '
         'M222 70 L262 0 H308 L345 70 H305 L299 57 H265 L259 70 Z M283 17 L270 43 H295 Z M367 70 L412 0 H452 L492 70 H450 L444 57 H410 L404 70 Z M429 17 L416 43 H440 Z '
         'M509 0 H550 L549 12 H509 Z M509 17 H548 L547 70 H507 Z M572 0 H640 C660 0 667 10 667 21 C667 33 661 39 649 42 C661 46 664 53 665 70 H630 C630 56 628 48 616 46 H600 L599 70 H567 Z M604 14 L602 32 H622 C630 32 634 28 634 23 C634 17 630 14 622 14 Z')
# orange line and the edge of the green tail (station / length, cabin eta)
LINE = [(0.0, -1.6), (0.05, -0.93), (0.077, -0.83), (0.126, -0.70), (0.171, -0.586), (0.227, -0.466), (0.291, -0.371), (0.355, -0.295), (0.402, -0.25), (0.457, -0.215), (0.538, -0.21), (0.60, -0.24), (0.66, -0.30),
        (0.717, -0.355), (0.755, -0.345), (0.803, -0.29), (0.859, -0.138), (0.904, 0.047), (0.955, 0.40), (1.0, 0.75)]
TAIL = [(0.70, -0.45), (0.725, -0.318), (0.744, -0.176), (0.762, -0.007), (0.780, 0.171), (0.792, 0.332), (0.804, 0.543), (0.815, 0.74), (0.825, 0.886), (0.834, 0.992), (0.842, 1.1)]


def title_img(px=500):
    return svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 667 70"><path fill="{C["green"]}" fill-rule="evenodd" d="{TITLE}"/></svg>', px)


def globe(px=1100):
    """radius 100: four meridians on each side, the equator and two parallels to each side whose ends bend away from it; the star on a white cut-out"""
    o = f'fill="none" stroke="{C["orange"]}" stroke-width="3.4"'; mer = ''.join(f'<ellipse cx="0" cy="0" rx="{r}" ry="97" {o}/>' for r in (31, 62)) + f'<path d="M0 -97 V97" {o}/>'
    par = f'<path d="M-97 0 H97" {o}/>' + ''.join(f'<path d="M-85 {47 * s} C-45 {25 * s} 45 {25 * s} 85 {47 * s} M-50 {83 * s} C-28 {54 * s} 28 {54 * s} 50 {83 * s}" {o}/>' for s in (1, -1))
    P = [(0, -62), (8, -22), (27, -29), (20, -9), (49, 0), (20, 9), (28, 28), (8, 22), (0, 60), (-8, 22), (-28, 28), (-20, 9), (-49, 0), (-20, -9), (-27, -29), (-8, -22)]; d = 'M' + ' L'.join(f'{x} {y}' for x, y in P) + ' Z'
    return svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-101 -101 202 202"><circle r="100" fill="{C["orange"]}"/><circle r="95.5" fill="{C["white"]}"/>{mer}{par}'
                     f'<path d="{d}" fill="{C["green"]}" stroke="{C["white"]}" stroke-width="7" stroke-linejoin="miter" paint-order="stroke"/><path d="{d}" fill="{C["green"]}"/></svg>', px)


def alliance(px=300):
    """the small grey alliance star behind the cockpit: five darts round an open five-pointed star (simplified)"""
    dart = ''.join(f'<path transform="rotate({72 * k})" d="M0 -48 L15 -16 L0 -21 L-15 -16 Z" fill="{C["grey"]}"/>' for k in range(5))
    return svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-50 -50 100 100">{dart}</svg>', px)


def paint(c):
    base(c, C['white']); fus = c.fuselage(); line = c.curve(LINE, 'cabin'); w = 0.17
    ts = np.interp((c.y - c.ycM) / c.hhM, [q[1] for q in TAIL], [q[0] for q in TAIL]) * c.L                     # station where the green of the tail begins at this height
    c.paint(c.aa(ts - c.s), C['green'], where=fus); c.below(line, C['dark'], where=fus); c.band(line, w, C['orange'], where=fus)
    c.paint(c.fin_proper().astype(float), C['green'])
    F = c.fin; yc = 7.21; le, te = np.polyval(F['le'], yc), np.polyval(F['te'], yc)
    c.fin_decal(globe(), (57.75 - le) / (te - le), (yc - F['yR']) / (F['yT'] - F['yR']), 5.0 / (F['yT'] - F['yR']), mode='text', where=c.fin_proper())
    put_title(c, title_img(), 0.99 / c.H, 9.97, 0.92 / c.H, 19.48)
    c.decal(alliance(), 4.37, 1.32, 0.62, where=fus, s_anchor='center')
    c.engines(C['cowl'], lip=C['lip']); c.hstab('#DADCDE'); c.pylons(C['cowl']); c.paint(((c.part == 'gdoor') & (np.abs(c.z) < 2.95)) * 1.0, C['dark'])      # (the outer gear doors belong to the wing)
    t = c.part == 'tip'; y0, y1 = np.percentile(c.y[t], 2), c.y[t].max(); v = (c.y - y0) / (y1 - y0)             # winglets: green above an orange line, dark green below
    c.paint(t * 1.0, C['green']); c.paint(t * (v < 0.36), C['orange']); c.paint(t * (v < 0.26), C['dark'])
