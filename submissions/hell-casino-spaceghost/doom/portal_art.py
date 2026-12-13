"""Build the two native doorway sprites from their register artwork using Pillow."""

import gzip
from pathlib import Path

from PIL import Image
from menu_art import entries

root = Path(__file__).resolve().parents[1]
with gzip.open(root / "web/doom/freedoom-base.gz", "rb") as base:
    colors = entries(base.read())["PLAYPAL"][:765]
palette = Image.new("P", (1, 1))
# Native decorations reserve index 255 for transparency.
palette.putpalette(colors + colors[:3])
sheet = Image.open(root / "web/art/duke-portals.webp").convert("RGBA")
width = sheet.width // 2
output = bytearray()
for i in range(2):
    door = sheet.crop((i * width, 0, (i + 1) * width, sheet.height)).resize(
        (72, 104), Image.Resampling.LANCZOS
    )
    inks = door.convert("RGB").quantize(palette=palette, dither=Image.Dither.NONE).tobytes()
    output.extend(
        255 if alpha < 100 else 0 if ink == 255 else ink
        for ink, alpha in zip(inks, door.getchannel("A").tobytes())
    )
(root / "doom/duke-portals.idx").write_bytes(output)
