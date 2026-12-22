"""<Airline> (<CODE>): <the scheme in one line>. Copy this file to brands/<CODE>.py and replace everything. docs/phase4/liveries.md has the steps.

Looked at <n> photos of <years>; <what differs between the types, what could not be seen>.
"""
from kit import *

C = dict(white='#F6F7F7', red='#C8102E', blue='#1D3F8B', grey='#C9CDD1')

BRAND = dict(
    code='CODE', name='Airline name', livery='the scheme in a few words', since=None,      # year of the scheme, None when not known
    # airlines=['CODE'],                    # callsign codes that wear it, when not just the code itself
    # types=['A321', 'B738'],               # default: every pair of tools/liveries/pairs.json with 7 movements or more
    colors=dict(white=(C['white'], 'approx'), red=(C['red'], 'measured on photo 12345678'), blue=(C['blue'], 'official document'), grey=(C['grey'], 'approx')),
    refs=[photo(12345678, 'Photographer', 'CC BY-SA 4.0', 2025, 'A321, port side'), photo(23456789, 'Photographer', 'CC BY 2.0', 2024, 'A321, starboard side')],
    evidence=dict(layout='measured on photo', titles='measured on photo', tail='approx'),
    lettering='Chinese title: Noto Serif SC Black (OFL), nearest free face; English title: Montserrat (OFL)',
    unknown=['the belly', 'the inboard side of the engines'],
    # transferred=dict(A20N='A321neo'),     # ICAO type -> the type its places were taken from, when the scheme was not seen on this type: the card of the aircraft says so
    # wears=dict(A333='CES'),               # ICAO type -> the airline whose colours it wears (the simple airframe takes them too); card=dict(A333='Livery: ...') says why on the card
    # colours of the simple airframe (far away, or while the texture loads) and of the added sharklets / split tips (tip)
    runtime=dict(top=C['white'], belly=C['grey'], tail=C['blue'], tail2=C['red'], eng=C['white'], tip=C['blue'], bellyLine=-0.5),
)


def paint(c):
    base(c, C['white'])
    belly(c, [(0.0, -1.2), (0.08, -0.62), (0.9, -0.55), (1.0, -0.1)], C['grey'])                                   # below a curve: (station / length, cabin eta)
    put_title(c, zh_image('航空公司', 'Noto Serif SC', 900, C['red']), 0.20, d1(c, 0.4), dy=0.20)                  # Chinese title from 0.4 cabin heights aft of door 1
    title(c, 'AIRLINE', 'Montserrat', 800, C['blue'], 0.13, 0.30 * c.L, dy=0.20)
    fin_all(c, C['blue'])
    c.fin_decal(svg_image('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M8 70 C30 20 60 12 92 16 C70 30 52 48 46 84 C38 66 26 62 8 70 Z" fill="#FFFFFF"/></svg>'), 0.5, 0.5, 0.5)
    c.engines(C['white']); c.tips(C['blue']); c.hstab('#DADCDE'); c.pylons('#E4E6E8')
