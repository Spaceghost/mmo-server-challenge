"""Generate Hell Casino's public quays, cashier platforms and gallery."""
import argparse
import gzip
from itertools import combinations
import math
from pathlib import Path

# In 25-unit cells. One diagonal journey is 85 * sqrt(2) cells.
WIDTH = 400
SPACING = 85
HALF = SPACING / 2
SITES = [(30 + SPACING * i, 30 + SPACING * j)
         for i in range(5) for j in range(5) if (i + j) % 2 == 0]


def controls(lane):
    """Control points for the first half of a railing, from mouth to crossing."""
    mouth, spread = 13, 10.5
    height = HALF + spread * lane
    width = HALF - mouth
    bend = math.copysign(1 - (1 - abs(lane)) ** 1.57, lane)
    extent = width + (width - 4.2) * bend
    middle = mouth + extent
    inside = lane < -.3
    x1 = mouth + extent * .85 * ((1 + lane) / 2) ** (.42 if inside else .8)
    y1 = -spread * lane + height * (.08 if inside else .24) * (1 - max(0., lane)) ** 2
    y2 = HALF - height * (.46 + .53 * min(1., max(0., lane) * 1.45))
    x2 = middle - min(extent * .58, (HALF - y2) * (.42 * (1 - abs(lane)) ** 2 + .045))
    return [(mouth, -spread * lane), (x1, y1), (x2, max(y1, y2)), (middle, HALF)]


def railing():
    """Six cubic curves form five separate walks between adjacent stops."""
    cells = set()
    crossings = []
    for wall in range(6):
        lane = (2 * wall - 5) / 5
        for sign in (-1, 1):
            points = controls(sign * lane)
            if sign == 1:
                crossings.append(points[-1][0])
            for i in range(161):
                t = i / 160
                s = 1 - t
                x, y = [math.floor(HALF + sign * (
                    a * s**3 + 3 * b * s**2 * t + 3 * c * s * t**2 + d * t**3 - HALF
                )) for a, b, c, d in zip(*points)]
                if 12 <= x <= SPACING - 13:
                    cells.add((x, y))

    # Offset the openings on the middle three paths so that a bend never
    # gives a straight shortcut through the rail on the opposite bank.
    for k in range(1, 4):
        a, b = crossings[k:k + 2]
        if b - a < 6:
            continue
        for sign in (-1, 1):
            gap = 42 - sign if k == 2 else math.floor((a + b - 1) / 2 - sign * .5 + .5)
            for x in range(int(a), int(b) + 1):
                if x != gap:
                    cells.add((x, 42 + sign))
    return cells


def terrain(*, pilot=False):
    # Everyone starts on foot. A boarding pass unlocks the gallery over
    # the whole map, including cells where railings block the public floor.
    rows = [bytearray(b"5" * WIDTH) for _ in range(WIDTH)]
    for x, y in SITES:
        # The outer eight exchanges lie near the end of a salon.
        # Fit them inside the same salon as their lamp and chip cart.
        outer = min(x, WIDTH - x, y, WIDTH - y) == 30
        for dx in range(-3, 3):
            for dy in range(-3, 3):
                if outer and not pilot and max(abs(dx + .5), abs(dy + .5)) > 2:
                    continue
                if (dx + .5)**2 + (dy + .5)**2 <= 9:
                    rows[y + dy][x + dx] = ord("7")
    rails = railing()
    for (x, y), (bx, by) in combinations(SITES, 2):
        if bx - x != SPACING or abs(by - y) != SPACING:
            continue
        for a, b in rails:
            col, row = (x + a, y + b) if by > y else (x + b, y - 1 - a)
            if 0 <= col < WIDTH and 0 <= row < WIDTH and rows[row][col] == ord("5"):
                rows[row][col] = ord("4")
    return b"free 3\nhotspot 2\n" + b"\n".join(rows) + b"\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true", help="replace both maps instead of checking")
    parser.add_argument("--pilot", type=Path, help="write the original thirteen round stops to a test file")
    args = parser.parse_args()
    if args.pilot:
        with args.pilot.open("xb") as out:
            out.write(terrain(pilot=True))
        return
    root = Path(__file__).resolve().parents[2]
    land = root / "terrain.txt"
    chart = root / "web/maps/quays.txt.gz"
    data = terrain()
    if args.write:
        land.write_bytes(data)
        chart.write_bytes(gzip.compress(data, compresslevel=9, mtime=0))
    if land.read_bytes() != data or gzip.decompress(chart.read_bytes()) != data:
        raise SystemExit("Maps differ. Regenerate with --write.")
    print(f"Verified {len(SITES)} stops on {data.count(b'7')} cells and {data.count(b'4')} rail cells.")


if __name__ == "__main__":
    main()
