"""Suparna Airlines (YZR), A320neo: the scheme of its sister Hainan Airlines (white, red and yellow wave, red fin with yellow curls) with its own red bird and titles.

Seen on two 737-800 of 2026, one from each side; no photo of its A320neo was found, so the scheme of the 737-800 is stretched between the doors of the A320neo.
On the starboard side the bird and the Chinese characters run from the nose aft (from right to left), the English title reads normally; the bird flies forward on both sides.
"""
import importlib.util, os
import kit
from kit import *

_s = importlib.util.spec_from_file_location('brand_CHH_for_YZR', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'CHH.py')); CHH = importlib.util.module_from_spec(_s); _s.loader.exec_module(CHH)
C = CHH.C

BRAND = dict(
    code='YZR', name='Suparna Airlines', livery='white body, red and yellow wave, red fin with yellow curls', since=None, uses=['CHH'],
    colors=dict(white=(C['white'], 'approx'), red=(C['red'], 'approx: the red of Hainan Airlines; the photos look a little brighter'), yellow=(C['yellow'], 'approx: the yellow of Hainan Airlines'), title=(C['title'], 'approx')),
    refs=[photo(201287996, 'Windmemories', 'CC BY-SA 4.0', 2026, '737-800, port side'), photo(187602528, 'Windmemories', 'CC BY-SA 4.0', 2026, '737-800, starboard side')],
    evidence=dict(layout='measured on photo (737-800)', titles='measured on photo (737-800)', tail='as Hainan Airlines, compared with both photos'),
    lettering='Chinese title: Noto Sans SC ExtraBold (OFL); English title: Archivo Bold (OFL); both nearest free faces; the bird is our own drawing',
    transferred=dict(A20N='737-800'), unknown=['the A320neo itself: scheme and places are taken from the 737-800'],
    runtime=dict(top=C['white'], belly=C['white'], tail=C['red'], tail2=C['yellow'], eng=C['white'], tip=C['red'], stripe=C['red'], bellyLine=-1.0),
)

# the bird, flying to the left (port side), box 108 x 140: wing in three feathers, body and curled tail
BIRD = ('M86 0 C98 20 100 42 84 60 C64 80 34 86 0 98 C10 90 20 88 28 84 C50 74 76 60 84 36 C88 24 88 12 86 0 Z M104 38 C108 58 104 74 90 86 C100 70 104 56 104 38 Z M96 46 C98 64 88 82 70 90 C84 76 92 62 96 46 Z '
        'M20 92 C36 98 40 104 34 112 C28 120 40 136 58 130 C72 124 72 104 56 106 C46 108 48 120 56 118 C50 126 42 120 44 112 C46 98 34 90 20 92 Z')


def bird(px=600): return svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 112 142"><path fill="{C["title"]}" d="{BIRD}"/></svg>', px)


CHH.TITLES[('YZR')] = dict(zh=(2.39, 4.68), em=1.82, zy=0.162, hz=0.121, en=(5.04, 9.2), he=0.105, ey=0.172, hna=1.3)
CHH.emblem = lambda: Image.new('RGBA', (8, 8), (0, 0, 0, 0))                                            # (its own is painted below)
CHH.zh_image = lambda t, *a, **k: kit.zh_image({'海南航空': '金鹏航空', '空航南海': '空航鹏金'}[t], *a, **k)
CHH.text_image = lambda t, *a, **k: kit.text_image('Suparna Airlines' if t.startswith('Hainan') else t, *a, **k)


def paint(c):
    CHH.TITLES[c.type] = CHH.TITLES['YZR']; CHH.SHIFT[c.type] = CHH.SHIFT['b738']; CHH.paint(c)
    c.decal(bird(), c.doors[0] + 1.86, c.winY + 0.72, 0.80, mode='mirror', where=c.fuselage(), s_anchor='center')
