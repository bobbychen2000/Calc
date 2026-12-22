"""Japan Airlines (JAL), 787-9: white all over, the red crane on the fin, dark JAPAN AIRLINES with the small flag behind it (since 2011).

The crane looks to the left on BOTH sides (on the starboard side towards the tail), and its letters JAL read from left to right on both: it is one picture, not a mirrored pair.
Places measured on a starboard photo that was laid flat with a camera fitted to our own model; the port photo shows the title at the same stations.
"""
from kit import *

C = dict(white='#F6F7F8', red='#E2332F', ink='#2A2950', lip='#A9ADB1')

BRAND = dict(
    code='JAL', name='Japan Airlines', livery='white, red crane on the fin', since=2011,
    colors=dict(white=(C['white'], 'approx'), red=(C['red'], 'measured on photo'), ink=(C['ink'], 'measured on photo')),
    refs=[photo(204095139, 'S5A-0043', 'CC BY 4.0', 2026, '787-9, starboard side from ahead'), photo(193720478, 'S5A-0043', 'CC BY 4.0', 2026, '787-9, port side'),
          photo(193720459, 'S5A-0043', 'CC BY 4.0', 2026, '787-9, starboard side, with the large titles of its alliance: for the fin only')],
    evidence=dict(layout='measured on photo', titles='measured on photo', tail='measured on photo'),
    lettering='title: Montserrat extra bold italic (OFL), slanted further, nearest free face; crane and its letters: our own outlines after the photo',
    note='the small mark of a children\'s charity and the words Boeing 787 on the aft body are left out',
    runtime=dict(top=C['white'], belly=C['white'], tail=C['white'], tail2=C['red'], eng=C['white'], tip=C['white']),
)

# the crane in units of 1/110 m as measured (x 338..745, y 381..848): a disc, the white field round head and neck, three slits between the feathers on each side, the letters
FIELD = ('M525 387 C590 389 640 425 658 470 C672 508 671 552 652 596 C636 636 608 670 574 670 C542 668 522 640 522 604 C523 560 560 524 610 491 C596 474 584 449 556 449 C541 449 534 460 527 469 '
         'L424 480 L528 485 C543 486 549 492 547 508 C543 535 508 566 492 600 C478 632 480 664 484 703 C478 690 470 672 462 664 C428 630 398 584 398 526 C399 450 452 392 525 387 Z')
SLITS = ['M725 484 C721 540 700 590 671 624 C692 580 708 530 713 470 Z', 'M748 562 C740 600 720 636 689 662 C710 632 728 598 737 560 Z', 'M746 640 C738 664 722 682 702 694 C716 678 727 660 733 640 Z',
         'M357 484 C361 540 376 592 402 630 C381 586 370 530 369 470 Z', 'M335 562 C342 602 360 638 389 664 C370 634 355 600 347 560 Z', 'M337 640 C346 668 360 686 379 698 C366 682 356 664 350 640 Z']
JAL_ = ('M488 717 H522 L506 767 C500 784 490 790 474 790 H450 L456 774 H466 C472 774 474 772 476 767 Z M548 717 H583 L590 789 H560 L559 775 H533 L525 789 H494 Z M557 734 L541 761 H558 Z M604 717 H640 L625 770 H659 L653 789 H583 Z')


def crane(px=1100):
    s = ''.join(f'<path d="{d}"/>' for d in [FIELD] + SLITS)
    return svg_image('<svg xmlns="http://www.w3.org/2000/svg" viewBox="336 379 411 471" preserveAspectRatio="none">'
                     f'<ellipse cx="541.5" cy="614.5" rx="203.5" ry="233.5" fill="{C["red"]}"/><g fill="{C["white"]}">{s}<path fill-rule="evenodd" d="{JAL_}"/></g></svg>', px)


def paint(c):
    base(c, C['white']); fus = c.fuselage(); k = c.L / 62.77
    put_title(c, text_image('JAPAN AIRLINES', font('Montserrat', 800, True), 420, C['ink'], spacing=0.05, italic_shear=0.24), 0.83 / c.H, 10.2 * k, 1.06 / c.H, 27.0 * k)
    fl = Image.new('RGBA', (300, 200), (255, 255, 255, 255)); d = ImageDraw.Draw(fl); d.rectangle([0, 0, 299, 199], outline=(170, 174, 180, 255), width=10); d.ellipse([92, 42, 208, 158], fill=tuple(int(v * 255) for v in hex_rgb(C['red'])) + (255,))
    c.decal(fl, 27.92 * k, 1.83, 0.42, mode='mirror', where=fus, s_anchor='center')
    im = crane(); im = im.resize((int(im.size[1] * 0.93), im.size[1]), Image.LANCZOS)                  # (0.87 on the flattened photo, where round things come out about 0.9 wide)
    F = c.fin; yc = 5.92; c.fin_decal(im, (57.1 * k - np.polyval(F['le'], yc)) / (np.polyval(F['te'], yc) - np.polyval(F['le'], yc)), (yc - F['yR']) / (F['yT'] - F['yR']), 4.2 / (F['yT'] - F['yR']), mode='text', where=c.fin_proper())
    c.engines(C['white'], lip=C['lip'], lip_len=0.12); c.tips(C['white']); c.hstab('#DADCDE'); c.pylons(C['white'])
