"""A double-sided card blank and 52 separate sets of printed pips.

The same WAD reader as MAP01 can fetch either face without decoding
the other fifty. Court cards sit for their portraits in the gallery.
"""

import math
import subprocess

import optics
from carve import BRASS, CREAM, GILT, shade
from reels import DIGITS, INK
from turntable import subject
from build_map import write_wad

PAPER = (244, 228, 186)
SUITS = [(19, 43, 44), (181, 30, 39), (177, 22, 36), (30, 22, 42)]
# In each suit the court is jack, queen, king.
COURT = [(0, 1, 2), (3, 7, 4), (5, 9, 8), (10, 6, 11)]
CAMEO = 192
RANKS = {
    "J": [[(0, 2), (1, 2), (0.8, 2), (0.8, 0.32), (0.64, 0.06), (0.41, 0), (0.15, 0.1), (0, 0.4)]],
    "Q": [
        [
            (0.5, 0),
            (0.17, 0.13),
            (0, 0.49),
            (0, 1.51),
            (0.17, 1.87),
            (0.5, 2),
            (0.83, 1.87),
            (1, 1.51),
            (1, 0.49),
            (0.83, 0.13),
            (0.5, 0),
        ],
        [(0.53, 0.44), (1.06, -0.1)],
    ],
    "K": [[(0, 0), (0, 2)], [(0, 0.71), (1, 2)], [(0.34, 1.15), (1, 0)]],
    "A": [[(0, 0), (0.5, 2), (1, 0)], [(0.17, 0.67), (0.83, 0.67)]],
}


def ruling(c, path, width, dye, depth=0.38, material=optics.STAIN):
    for (x, y), (u, v) in zip(path, path[1:]):
        c.rod((x, y, -depth), (u, v, -depth), width, dye, material, (0, 0, -1), pitch=1.48 * width)


def blank():
    c = subject()
    for side in (-1, 1):
        for i in range(170):
            h = (i - 84.5) * 27 / 170
            reach = 8.48 + math.sqrt(1.02**2 - max(0, abs(h) - 12.48) ** 2)
            for j in range(120):
                u = (j - 59.5) * reach / 60
                edge = min(reach - abs(u), 13.5 - abs(h))
                if edge < 0.19:
                    dye, finish = BRASS, optics.GOLD
                elif abs(edge - 0.61) < 0.095:
                    dye, finish = GILT, optics.GOLD
                elif side == 1:
                    # Sized paper and ink share a thin coat of varnish. Use
                    # the subdued reflection of the leaded window borders
                    # to keep the face legible under the house lamps.
                    fibre = 0.994 + 0.005 * math.sin(1.25 * j + 2.17 * i)
                    dye, finish = shade(PAPER, fibre - 0.045 / (edge + 0.15)), optics.LEAD
                elif edge < 1.12:
                    dye, finish = INK, optics.LACQUER
                elif min(abs(math.remainder(u + s * h, 2.5)) for s in (-1, 1)) < 0.109:
                    dye, finish = (223, 137, 68), optics.GOLD
                else:
                    dye, finish = (113, 16, 37), optics.VELVET
                c.dot(
                    (u, h, -0.16 * side), (0.117, 0.117, 0.052), dye, material=finish, normal=(0, 0, -side)
                )
    # The back carries a gilt compass rose over a field of damask.
    for i in range(300):
        a = math.tau * i / 300
        u, v = math.sin(a), math.cos(a)
        for r in (5.11, 5.45):
            c.dot((u * r, v * r, 0.31), (0.085, 0.085, 0.04), GILT, material=optics.GOLD, normal=(0, 0, 1))
    for i in range(16):
        angle = math.tau * i / 16
        r = 4.9 if i % 2 == 0 else 3.36
        for side in (-1, 1):
            a = angle + side * math.pi / 16
            c.rod(
                (1.57 * math.sin(a), 1.57 * math.cos(a), 0.34),
                (r * math.sin(angle), r * math.cos(angle), 0.34),
                0.117,
                CREAM if side == 1 else GILT,
                optics.GOLD,
                (0, 0, 1),
                pitch=0.19,
            )
    c.dot((0, 0, 0.36), (0.73, 0.73, 0.14), CREAM, material=optics.GOLD, normal=(0, 0, 1))
    return c


def heart():
    paths = []
    for i in range(96):
        a = math.tau * i / 96
        u = math.sin(a) ** 3
        v = (13 * math.cos(a) - 5 * math.cos(2 * a) - 2 * math.cos(3 * a) - math.cos(4 * a) + 2) / 15
        paths.append((u, v))
    return paths


def shape(suit):
    stem = [(-0.31, -0.99), (0.31, -0.99), (0.12, -0.69), (0.078, 0.03), (-0.078, 0.03), (-0.12, -0.69)]
    if suit == 0:

        def leaf(x, y):
            return [
                (x + 0.503 * math.sin(i * math.tau / 40), y + 0.51 * math.cos(i * math.tau / 40))
                for i in range(40)
            ]

        return [leaf(0, 0.49), leaf(-0.49, -0.26), leaf(0.49, -0.26), stem]
    if suit == 1:
        return [[(0, 1.05), (0.91, 0), (0, -1.05), (-0.91, 0)]]
    if suit == 2:
        return [heart()]
    return [[(x, -0.9 * y + 0.09) for x, y in heart()], stem]


def pip(c, suit, x, h, r, side=1):
    dye = SUITS[suit]
    for path in shape(suit):
        edges = list(zip(path, path[1:] + path[:1]))
        n = math.ceil(1.06 * r / 0.082)
        delta = 1.06 * r / n
        for i in range(-n, n):
            v = (i + 0.5) * delta / r
            hits = sorted(
                a + (v - b) * (d - a) / (e - b) for (a, b), (d, e) in edges if (b <= v) != (e <= v)
            )
            for left, right in zip(hits[::2], hits[1::2]):
                span = (right - left) * r
                if span < 0.025:
                    continue
                count = math.ceil(span / 0.163)
                for j in range(count):
                    u = left * r + (j + 0.5) * span / count
                    tint = shade(dye, 0.87 + 0.13 * v - 0.08 * u / r)
                    c.dot(
                        (x + u, h + v * r * side, -0.365),
                        (0.78 * span / count, 0.77 * delta, 0.032),
                        tint,
                        material=optics.STAIN,
                        normal=(0, 0, -1),
                    )


def layout(number):
    """Two columns with pairs of centre pips on the eights and tens."""
    if number in (2, 3):
        for y in [9, -9] if number == 2 else [9, 0, -9]:
            yield 0, y
        return
    # Give the two-digit index an extra half pip of clearance.
    extent = 7.38 if number == 10 else 8.58
    rows = [extent, -extent]
    if 6 <= number < 9:
        rows.insert(1, 0)
    if number >= 9:
        rows = [extent, extent / 3, -extent / 3, -extent]
    for x in (-3.62, 3.62):
        for y in rows:
            yield x, y
    if number in (5, 9):
        yield 0, 0
    if number in (7, 8, 10):
        yield 0, 4.92 if number == 10 else 4.29
    if number in (8, 10):
        yield 0, -4.92 if number == 10 else -4.29


def portrait(c, sheet, suit, rank):
    index = COURT[suit][rank - 9]
    rx = 5.81
    ry = 8.53
    dye = (19, 68, 61) if suit in (0, 3) else (104, 25, 37)
    for i in range(CAMEO):
        v = 1 - (i + 0.5) * 2 / CAMEO
        for j in range(CAMEO):
            u = (j + 0.5) * 2 / CAMEO - 1
            if u * u + v * v > 1:
                continue
            offset = 4 * ((i + index // 4 * CAMEO) * 4 * CAMEO + j + index % 4 * CAMEO)
            alpha = sheet[offset + 3] / 255
            tint = tuple(round(alpha * sheet[offset + k] + dye[k] * (1 - alpha)) for k in range(3))
            c.dot(
                (rx * u, ry * v, -0.358),
                (0.044, 0.065, 0.024),
                tint,
                material=optics.STAIN,
                normal=(0, 0, -1),
            )
    for distance, metal in ((0.01, INK), (0.23, GILT), (0.56, BRASS)):
        contour = [
            ((rx + distance) * math.cos(i * math.tau / 232), (ry + distance) * math.sin(i * math.tau / 232))
            for i in range(233)
        ]
        ruling(c, contour, 0.102, metal, 0.437, optics.GOLD)
    for side in (-1, 1):
        pip(c, suit, 0, 10.64 * side, 1.187, side)


def face(sheet, number):
    suit, rank = divmod(number, 13)
    label = "JQKA"[rank - 9] if rank >= 9 else str(rank + 2)
    c = subject()
    for side in (-1, 1):
        for j, ch in enumerate(label):
            paths = [DIGITS[int(ch)]] if ch.isdigit() else RANKS[ch]
            for path in paths:
                start, width = (-7.63 + 1.53 * j, 1.22) if rank == 8 else (-6.98, 1.91)
                pts = [((start + (x - 0.5) * width) * side, (9.41 + y * 1.38) * side) for x, y in path]
                ruling(c, pts, 0.158, SUITS[suit])
        pip(c, suit, -6.98 * side, 7.86 * side, 0.962, side)
    if rank == 12:
        # Ace. A narrow radial engraving surrounds a single large suit.
        for k in range(128):
            a = math.tau * k / 128
            u, v = math.sin(a), math.cos(a)
            r = 6.48 + 0.33 * math.cos(8 * a)
            ruling(c, [(5.9 * u, 5.9 * v), (r * u, r * v)], 0.067, BRASS, 0.354, optics.GOLD)
        pip(c, suit, 0, 0, 5.29)
    elif rank >= 9:
        portrait(c, sheet, suit, rank)
    else:
        pips = list(layout(rank + 2))
        assert len(pips) == rank + 2
        for x, y in pips:
            pip(c, suit, x, y, 1.52 if rank < 5 else 1.385, -1 if y < 0 else 1)
    return c


def pack(c):
    return optics.encode("cards", c)[0]


if __name__ == "__main__":
    sheet = subprocess.check_output(
        [
            "magick",
            str(optics.OUT / "portraits.webp"),
            "-filter",
            "Lanczos",
            "-resize",
            f"{4 * CAMEO}x{3 * CAMEO}",
            "-depth",
            "8",
            "rgba:-",
        ]
    )
    assert len(sheet) == 4 * 12 * CAMEO**2
    cover = blank()
    lumps = [("STOCK", pack(cover))]
    total = len(cover.alphas)
    for i in range(52):
        card = face(sheet, i)
        lumps.append((f"FACE{i}", pack(card)))
        total += len(card.alphas)
    wad = optics.OUT / "cards.wad"
    write_wad(wad, lumps)
    print(f"High Card: {total:,} degree-four splats, {wad.stat().st_size:,} bytes")
