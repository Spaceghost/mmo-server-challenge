"""Keep atlas allocation proportional to the materials used by MAP01."""
from pathlib import Path
import sys
root=Path(sys.argv[1])/'src'
p=root/'renderer.ts'
p.write_text(p.read_text().replace('.wgsl?raw','.wgsl'))
p=root/'doom/textures.ts'
s=p.read_text().replace('extractAll(): void', 'extractAll(used: Set<string>): void')
source='    this.composeTextures();'
assert s.count(source)==1
s=s.replace(source,'''    for (const key of this.textureDefs.keys()) if (!used.has(key)) this.textureDefs.delete(key);
    for (const key of this.flats.keys()) if (!used.has(key)) this.flats.delete(key);
    this.composeTextures();''')
# The composed IWAD preserves vanilla F1/F2 markers nested inside F_START.
s=s.replace("name === 'F_START' || name === 'F1_START' || name === 'F2_START' || name === 'FF_START'", "name === 'F_START'")
s=s.replace("name === 'F_END' || name === 'F1_END' || name === 'F2_END' || name === 'FF_END'", "name === 'F_END'")
p.write_text(s)
