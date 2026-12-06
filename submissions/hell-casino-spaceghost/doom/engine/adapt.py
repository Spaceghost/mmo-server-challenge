"""Expose Doom's clipped sprite columns for WebGPU composition and real multiplayer checks."""
from pathlib import Path

def replace(path, old, new):
    file = Path(path)
    text = file.read_text()
    assert text.count(old) == 1, (path,old)
    file.write_text(text.replace(old, new))

replace('r_main.c','    R_DrawMasked ();', '''    extern void casino_mask(int);
    casino_mask(0);
    R_DrawMasked ();
    casino_mask(1);''')
replace('r_things.c','if (!viewangleoffset)', 'extern int casino_seated(void);\n    if (!viewangleoffset && !casino_seated())')
replace('r_things.c','void R_DrawMaskedColumn (column_t* column)', '''static int casino_peer_column;
extern void casino_column(int,int,int,int);
void R_DrawMaskedColumn (column_t* column)''')
replace('r_things.c','    colfunc ();', '    casino_column(dc_x,dc_yl,dc_yh,casino_peer_column);\n            colfunc ();')
replace('r_things.c','vis->mobjflags = thing->flags;', '''vis->mobjflags = thing->flags;
    if (thing->type == MT_PLAYER && !thing->player) vis->mobjflags |= 0x40000000;''')
replace('r_things.c','    patch = W_CacheLumpNum (vis->patch+firstspritelump, PU_CACHE);','''    casino_peer_column = (vis->mobjflags & 0x40000000) != 0;
    patch = W_CacheLumpNum (vis->patch+firstspritelump, PU_CACHE);''')
replace('r_things.c','    colfunc = basecolfunc;\n}', '    colfunc = basecolfunc;\n    casino_peer_column = 0;\n}')
replace('r_main.c','    R_ClearPlanes ();','    extern void casino_begin_view(void);\n    casino_begin_view();\n    R_ClearPlanes ();')
replace('r_plane.c','    colfunc ();','    extern void casino_column(int,int,int,int);\n                    casino_column(dc_x,dc_yl,dc_yh,0);\n                    colfunc ();')
