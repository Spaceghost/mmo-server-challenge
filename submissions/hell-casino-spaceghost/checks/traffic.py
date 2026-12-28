"""Cross-check the archive, queue model and optional visibility census."""
import csv
import gzip
import json
from pathlib import Path
import struct
import subprocess
import sys
import tempfile

scaling = Path(__file__).resolve().parents[1] / "research/scaling"
sys.path.insert(0, str(scaling))
import traffic  # noqa: E402


def check_archive():
    # At 40 Gbit/s exactly 250 MB fit in one tick.
    assert list(traffic.queue([500_000_000, 125_000_000, 1], 40)) == [50, 25, 0]
    with gzip.open(scaling / "load.json.gz", "rt") as source:
        runs = json.load(source)
    assert len(runs) == 4 * len(traffic.ROUTES)
    for _, seed in traffic.ROUTES:
        for mode, start in [("fixed", 2400), ("gradual", 32720)]:
            for build in ("before", "after"):
                run = runs[f"{seed}-{mode}-{build}"]
                assert run["first"] == start
                data = traffic.ipv4(run)
                peak = max(sum(data[i:i+20]) for i in range(len(data) - 19))
                assert max(v for _, v in traffic.series(data)) == peak * 8e-9
                assert traffic.timing(run)[-1] == sum(t[0] > 50_000_000 for t in run["nanoseconds"])
    with tempfile.TemporaryDirectory() as tmp:
        plot = Path(tmp) / "load.svg"
        subprocess.run([sys.executable, "-B", scaling / "traffic.py",
                        "--archive", scaling / "load.json.gz", plot],
                       check=True, stdout=subprocess.DEVNULL)
        assert plot.read_bytes() == (scaling / "load.svg").read_bytes()
    print("All 16 traces reproduced the committed traffic chart.")


def check_census(program):
    # Exhaust every ordered pair. Include the exact radii, map corners, a
    # stationary crowd and a far pair that ends outside the 150-unit circle.
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "positions.f32"
        frames = [[(0, 0), (49, 0), (50, 0), (150, 0), (149, 0), (151, 0),
                   (10_000, 10_000), (110 + 5*t, 0)] +
                  [(800 + 23*i, 502 + (t if i % 2 else 0)) for i in range(36)]
                  for t in range(28)]
        n = len(frames[0])
        path.write_bytes(b"".join(struct.pack("ff", *p) for frame in frames for p in frame))

        def census(*args):
            out = subprocess.check_output([program, str(n), path, "0", "5", *args], text=True)
            return [list(map(int, row)) for row in list(csv.reader(out.splitlines()))[1:]]

        legacy = census()
        assert len(legacy) == 5
        for start in range(4):
            measured = census(str(start))
            assert [r[:6] for r in measured] == legacy
            for t, *row in measured:
                near, far, total, close = [0] * 4, 0, 0, 0
                for i in range(n):
                    for j in range(n):
                        if i == j:
                            continue
                        ds = [sum((a-b)**2 for a, b in zip(f[i], f[j])) for f in frames[t-4:t+4]]
                        far += max(ds) <= 149.999**2 and min(ds[4:]) > 50.001**2
                        for k, d in enumerate(ds[4:]):
                            near[k] += d <= 49.999**2
                            close += d <= 50**2
                            radius = 50 if (i // 16 + i % 16 + k + start) % 4 else 150
                            total += d <= radius**2
                assert row[:7] == near + [far, total, close]
                assert 0 < row[7] < total
    print("The lower bound and all four survey phases match the exhaustive counts.")


if __name__ == "__main__":
    check_archive()
    if len(sys.argv) > 1:
        check_census(sys.argv[1])
