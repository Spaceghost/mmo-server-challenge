"""Encode the mean colours and elliptical footprints of the far bank."""
import subprocess
import tempfile
from pathlib import Path

from optics import BAKER, HERE, OUT


def bake():
    OUT.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory() as work:
        src, dst = Path(work)/"banks", Path(work)/"splats"
        with src.open("wb", buffering=0) as out:
            out.write(b"HRG\1")
            for name in ("moonrise", "quarter"):
                path = HERE/"atelier"/(name+".png")
                if subprocess.check_output(["magick", "identify", "-format", "%wx%h", path]) != b"2172x724":
                    raise ValueError(f"Unexpected dimensions in {path}")
                subprocess.run(["magick", path, "-depth", "8", "rgb:-"], stdout=out, check=True)
        subprocess.run([BAKER, src, dst], check=True)
        # Alpha is data. Keep all four channels exact through the codec.
        data = dst.read_bytes()
        assert len(data) == 4096*724*4 and min(data[3::4]) > 0
        sky = OUT/"waterline.webp"
        subprocess.run(["magick", "-size", "4096x724", "-depth", "8", "rgba:-",
                        "-strip", "-define", "webp:lossless=true", sky], input=data, check=True)
        if subprocess.check_output(["magick", sky, "-depth", "8", "rgba:-"]) != data:
            raise ValueError("The WebP encoder modified the sky splats")


if __name__ == "__main__":
    bake()
