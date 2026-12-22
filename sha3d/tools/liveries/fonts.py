# forked from sfo3d@e3218d6 tools/liveries/fonts.py (sha3d: own cache; a font that cannot be had is an error, not DejaVu; glyph check)
"""Free fonts for re-drawing airline titles (SIL Open Font License, from Google Fonts; no airline font or logo file is used). Each is downloaded once into
refs/cache/fonts/ (gitignored). font(family, weight, italic) -> path of a .ttf."""
import os, re, urllib.request
from common import ROOT

DIR = os.path.join(ROOT, 'refs', 'cache', 'fonts')
_cmap = {}
USED = set()              # (family, weight, italic) asked for since it was last emptied: bake.py writes them down with each texture


def font(family, weight=700, italic=False):
    os.makedirs(DIR, exist_ok=True); USED.add((family, weight, bool(italic)))
    fn = os.path.join(DIR, f"{family.replace(' ', '')}-{weight}{'i' if italic else ''}.ttf")
    if os.path.exists(fn): return fn
    # (a family without an italic, or with one weight only, refuses the axis form)
    fam = family.replace(' ', '+'); forms = [f'{fam}:ital,wght@{1 if italic else 0},{weight}'] + ([] if italic else [f'{fam}:wght@{weight}'] + ([fam] if weight == 400 else []))
    err = None
    for q in forms:
        try:
            css = urllib.request.urlopen(urllib.request.Request('https://fonts.googleapis.com/css2?family=' + q, headers={'User-Agent': 'Mozilla/4.0'}), timeout=30).read().decode()
            url = re.search(r'url\((https://[^)]+\.ttf)\)', css).group(1); data = urllib.request.urlopen(url, timeout=120).read()
            tmp = f'{fn}.{os.getpid()}'
            with open(tmp, 'wb') as f: f.write(data)
            os.replace(tmp, fn); return fn
        except Exception as e: err = e
    raise RuntimeError(f'font {family} {weight}{" italic" if italic else ""}: not on Google Fonts in this weight, or no network ({err})')


def need_glyphs(text, path):
    """stop when the font lacks a character of the text"""
    if path not in _cmap:
        from fontTools.ttLib import TTFont
        _cmap[path] = set(TTFont(path, lazy=True, fontNumber=0).getBestCmap())
    miss = [ch for ch in text if not ch.isspace() and ord(ch) not in _cmap[path]]
    if miss: raise ValueError(f'{os.path.basename(path)} has no glyph for {"".join(miss)}')
