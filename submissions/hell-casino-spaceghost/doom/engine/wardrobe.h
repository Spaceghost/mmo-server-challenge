// SPDX-License-Identifier: GPL-2.0-or-later
// Reuse Doom's actual patch, facing, pose, order and wall clips. Keep the
// native pixels too. A failed atlas load or a large crowd can always fall
// back to those pixels without missing a visitor.
#define CLOSE_ACTORS 64
typedef struct {
    int32_t pose, first, last, start, inverse, scale, top, east, north, feet;
    uint32_t clips[WIDTH];
} Costume;
_Static_assert(sizeof(Costume) == (10+WIDTH)*4, "wardrobe.js stride");
static Costume wardrobe[CLOSE_ACTORS];
static uint8_t cloth[WIDTH*HEIGHT];
static int stitching, costumes, coin_sheet;
static unsigned liveries;

API int casino_costumes(void) { return costumes; }
API const Costume *casino_wardrobe(void) { return wardrobe; }
API const uint8_t *casino_cloth(void) { return cloth; }

// Atlas order also appears in doom/lantern/wardrobe.py.
static int costume_pose(const char *name, int flags) {
    if (!memcmp(name, "PLAY", 4)) {
        int view = name[5]-'1';
        if (view < 0 || view >= 5 || name[4] < 'A' || name[4] > 'G') return -1;
        int step = (flags & 0x10000000) && name[4] <= 'D' ? 1+name[4]-'A' : 0;
        int color = (flags & MF_TRANSLATION) >> MF_TRANSSHIFT;
        return 12+25*color+step*5+view;
    }
    static const char staff[][7] = {
        "CBRAA0", "COL3A0", "COL2A0", "COL4A0", "POL5A0", "POL1A0",
        "POL4A0", "POL2A0", "COL6A0", "ELECA0", "TRE1A0", "SMITA0"
    };
    for (int i=0; i<12; i++) if (!memcmp(staff[i], name, 6)) return i;
    return -1;
}

int casino_costume(const vissprite_t *vis, int lump, int remaining,
                   int center, const short *top, const short *bottom) {
    if (!stitching || !remaining || remaining > CLOSE_ACTORS || costumes >= CLOSE_ACTORS ||
        vis->scale < FRACUNIT/8 || !vis->xiscale || !vis->colormap ||
        vis->x1 < 0 || vis->x1 > vis->x2 || vis->x2 >= WIDTH) return 0;
    // A negative patch carries the toss age. The front and back are
    // struck with the same die, so a half turn covers every pose.
    int pose;
    if (vis->patch < 0) {
        if (!coin_sheet) return 0;
        pose = 112 + ((-1-vis->patch) & 7);
    } else {
        pose = costume_pose(lumpinfo[lump].name, vis->mobjflags);
    }
    if (pose < 0) return 0;
    Costume *c = &wardrobe[costumes++];
    c->pose = pose;
    // Announce the requested livery even on a cold visit. Returning no
    // owner keeps this player in Doom's clipped native foreground until
    // the browser has decoded the matching sheet.
    if (pose >= 12 && pose < 112 && !(liveries & (1u << ((pose-12)/25)))) return 0;
    c->first = vis->x1;
    c->last = vis->x2;
    c->start = vis->startfrac;
    c->inverse = vis->xiscale;
    c->scale = vis->scale;
    c->top = center - ((int64_t)vis->texturemid * vis->scale >> FRACBITS);
    c->east = vis->gx;
    c->north = vis->gy;
    c->feet = vis->gz;
    for (int x=c->first; x<=c->last; ++x)
        c->clips[x] = (uint16_t)(top[x]+1) | ((uint32_t)(uint16_t)bottom[x] << 16);
    return costumes;
}
