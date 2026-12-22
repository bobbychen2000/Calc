"""Pictures of single parts, with the software renderer of lib/raster.py.  one(parts, path): six views;  catalogue(dir): the two preview sheets of docs/shared/."""
from __future__ import annotations

from pathlib import Path

import numpy as np

from lib import raster
from . import builders, gltf

W, H = 420, 300


def shot(parts, view, size=(W, H), zoom=1.0, target=None, fov=26.0, ground=None, ssaa=2):
    """One picture (PIL) of parts from a named view or a direction."""
    use = [p for p in parts if p.meshes]
    cam = raster.view_camera(use, view, *size, fov=fov, zoom=zoom, target=target)
    return raster._pil(raster.Shot(use, cam, gltf.Look, ssaa, ground=ground).image())


def one(parts, path):
    """Six views of a part."""
    return raster.sheet(parts, path, gltf.Look, views=("front34", "rear34", "side", "front", "plan", "belly"), size=(560, 380), cols=3, ground=None)


def grid(cells, cols, path, size=(W, H), quality=88, limit=390_000):
    """cells = [(caption, PIL image)] -> one JPEG under `limit` bytes."""
    from PIL import Image, ImageDraw, ImageFont
    rows, band = int(np.ceil(len(cells) / cols)), 38
    img = Image.new("RGB", (cols * size[0], rows * (size[1] + band)), (255, 255, 255))
    try:
        font = ImageFont.load_default(13)
    except TypeError:
        font = ImageFont.load_default()
    for k, (text, im) in enumerate(cells):
        x, y = (k % cols) * size[0], (k // cols) * (size[1] + band)
        img.paste(im, (x, y + band))
        d = ImageDraw.Draw(img)
        for i, line in enumerate(text.split("\n")):
            d.text((x + 8, y + 3 + 16 * i), line, fill=(20, 24, 30), font=font)
    for q in range(quality, 40, -4):
        img.save(path, quality=q, optimize=True)
        if Path(path).stat().st_size < limit:
            break
    return str(path)


def catalogue(out, only=()):
    """aircraft_parts_1.jpg (engines, propeller, rotor, flight deck, winglet) and aircraft_parts_2.jpg (wheels, gear cycle, flap travel)."""
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    B, done = builders.PARTS, []
    if not only or "1" in only:
        c = []
        n1 = B["nacelle"]()
        c.append(("nacelle  dia=1.8 blades=20 nozzle=separate", shot(n1, (-1.0, -0.62, 0.22))))
        c.append(("the same from behind", shot(n1, (1.0, -0.75, 0.25))))
        c.append(("nacelle  nozzle=mixed blades=24 blade=metal", shot(B["nacelle"](nozzle="mixed", blades=24, blade="metal", edge=0.0, flat=0.05), (-1.0, 0.75, 0.25))))
        c.append(("fan  blades=18 sweep=0.32 solidity=1.3", shot(B["fan"](blades=18, sweep=0.32, solidity=1.3), (-1.0, 0.12, 0.10))))
        c.append(("fan  blades=22", shot(B["fan"](blades=22), (-1.0, -0.65, 0.30))))
        c.append(("fan  blades=36 solidity=0.95 shroud=0.6\nblade=metal nose=cone sweep=0.05 belly=0.03", shot(B["fan"](blades=36, solidity=0.95, shroud=0.6, blade="metal", edge=0.0, nose="cone", sweep=0.05, belly=0.03), (-1.0, 0.30, 0.18))))
        c.append(("fan  only=1 spinner=0 detail=3: one blade", shot(B["fan"](only=1, spinner=False, detail=3), (-0.75, 0.75, 0.15))))
        c.append(("propeller  dia=2.6 blades=5", shot(B["propeller"](), (-1.0, -0.55, 0.12))))
        c.append(("propeller  blades=2 dia=1.9 section=clark pitch=fixed", shot(B["propeller"](blades=2, dia=1.9, section="clark", tip="round", pitch="fixed", chord=0.16, spinner=0.15, spinner_len=0.36), (-1.0, 0.5, 0.15))))
        c.append(("rotor  blades=3 dia=10.6 (hub)", shot(B["rotor"](), (-1.0, -0.75, 0.42), zoom=5.0, target=(0, 0, -0.15))))
        ws = B["windshield"]()
        c.append(("windshield  post=0.022 seats=2", shot(ws, (-1.0, -0.62, 0.30), zoom=1.35, target=(1.9, 0, 0.75))))
        c.append(("the same, close", shot(ws, (-1.0, 0.40, 0.42), zoom=2.6, target=(2.0, 0, 0.95))))
        c.append(("winglet  height=1.5 cant=15 blend=0.7", shot(B["winglet"](), (-1.0, 0.9, 0.35))))
        c.append(("winglet  cant=78 sweep=58 height=0.32 blend=0.9\n(a raked tip)", shot(B["winglet"](cant=78, sweep=58, height=0.32, blend=0.9, tip_chord=0.22), (-1.0, 0.75, 0.75))))
        c.append(("winglet  cant=4 blend=0.2 height=0.9 (upright)", shot(B["winglet"](cant=4, blend=0.2, height=0.9), (1.0, 0.9, 0.30))))
        done.append(grid(c, 3, out / "aircraft_parts_1.jpg"))
    if not only or "2" in only:
        c = []
        w = B["wheel"]()
        c.append(("wheel  d=1.1 w=0.4 rim=0.51: tyre stands flat,\nrim + discs are a node of their own", shot(w, (-0.45, 1.0, 0.18), ground=-0.52, zoom=0.92)))
        c.append(("the brake side", shot(w, (0.5, -1.0, 0.20), ground=-0.52, zoom=0.92)))
        c.append(("nose_wheel  twin=0.42", shot(B["nose_wheel"](), (-1.0, 0.75, 0.15), ground=-0.335, zoom=0.92)))
        g = B["gear_main"](skin=True)
        v = dict(view=(-1.0, 0.55, -0.12), target=(0.0, -0.40, 1.18), zoom=1.30)
        for k, t in ((1.0, "gear_main  down: door on the leg with its rods,\nhinged door outboard, folding brace inboard"), (0.90, "belly door open"), (0.55, "half way"), (0.30, "nearly in"), (0.0, "up, doors shut")):
            c.append((t, shot(gltf.posed(g, {"gear": k}), **v, ground=0.0)))
        b = B["gear_main"](axles=2, twin=0.95, d=1.25, w=0.46, rim=0.55, height=2.9, r=0.14, skin=True)
        c.append(("gear_main  axles=2 twin=0.95 d=1.25 height=2.9", shot(b, (-1.0, 0.55, -0.12), target=(0.0, -0.40, 1.42), zoom=1.32, ground=0.0)))
        s = B["gear_main"](kind="trailing", twin=0.0, d=0.62, w=0.20, rim=0.305, height=1.10, r=0.036, trail=0.22, squat=0.02, skin=True)
        c.append(("gear_main  kind=trailing twin=0 (small jet)", shot(s, (-1.0, 0.70, -0.12), target=(0.05, -0.15, 0.60), zoom=2.0, ground=0.0)))
        n = B["gear_nose"](skin=True)
        c.append(("gear_nose  down", shot(n, (-1.0, 0.62, -0.10), ground=0.0, target=(-0.6, 0, 0.85), zoom=1.2)))
        c.append(("gear_nose  half way", shot(gltf.posed(n, {"gear": 0.5}), (-1.0, 0.62, -0.10), ground=0.0, target=(-0.6, 0, 0.85), zoom=1.2)))
        f = B["flap"]()
        for d in (0, 10, 20, 35):
            c.append((f"flap  kind=fowler, {d} deg" + (": out first, then down" if d == 10 else ""), shot(gltf.posed(f, {"flap": d}), (0.75, 1.0, 0.16), zoom=1.5, target=(2.05, 1.5, -0.12))))
        c.append(("spoilers up, flap 35 deg", shot(gltf.posed(f, {"flap": 35, "spoiler": 1}), (1.0, 0.70, 0.45), zoom=1.2, target=(1.9, 1.3, 0.0))))
        c.append(("from below: track fairings", shot(gltf.posed(f, {"flap": 35}), (0.80, 0.8, -0.42), zoom=1.3, target=(1.9, 1.3, -0.1))))
        done.append(grid(c, 3, out / "aircraft_parts_2.jpg"))
    return done

