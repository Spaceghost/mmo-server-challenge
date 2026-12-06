// SPDX-License-Identifier: GPL-2.0-or-later
// A browser platform for DoomGeneric. Multiplayer authority belongs to the Nelua server.
#include <emscripten.h>
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include "doomgeneric.h"
#include "doomstat.h"
#include "p_local.h"
#include "i_video.h"
#include "v_video.h"
#include "w_wad.h"
#include "z_zone.h"
#include "am_map.h"

#define WIDTH 320
#define HEIGHT 200
#define PEERS 1024
#define API EMSCRIPTEN_KEEPALIVE

static uint8_t before_sprites[WIDTH * HEIGHT], sprite_mask[WIDTH * HEIGHT];
static uint32_t frame[WIDTH * HEIGHT], overlay[WIDTH * HEIGHT];
static mobj_t *peers[PEERS];
static int peer_pixels;
static int shown[15], seat = 0, in_map = 0;
extern boolean singletics;
extern void AM_Start(void);
extern void P_SetPsprite(player_t *, int, statenum_t);

void DG_Init(void) {}
void DG_SetWindowTitle(const char *title) { (void)title; }
void DG_SleepMs(uint32_t ms) { (void)ms; }
int DG_GetKey(int *down, unsigned char *key) { (void)down; (void)key; return 0; }
uint32_t DG_GetTicksMs(void) { return (uint32_t)emscripten_get_now(); }
int casino_seated(void) { return seat; }

static void row(int first, int count, int y) {
    for (int i = 0; i < count; i++) {
        int v = shown[first+i];
        if (v < 0) continue;
        char lump[9];
        snprintf(lump, sizeof(lump), "HCC%02d", v);
        V_DrawPatch(160 - (count*23-3)/2 + i*23, y, W_CacheLumpName(lump, PU_CACHE));
    }
}
API int casino_peer_pixels(void) { return peer_pixels; }
void casino_column(int x, int lo, int hi, int peer) {
    if (x < 0 || x >= WIDTH) return;
    if (lo < 0) lo = 0;
    if (hi >= HEIGHT) hi = HEIGHT-1;
    for (int y=lo;y<=hi;y++) sprite_mask[y*WIDTH+x] = 1;
    if (peer && hi>=lo) peer_pixels += hi-lo+1;
}
void casino_begin_view(void) {
    peer_pixels = 0;
    memset(sprite_mask,0,sizeof(sprite_mask));
}
void casino_mask(int sprites_drawn) {
    if (!sprites_drawn) {
        memcpy(before_sprites, I_VideoBuffer, sizeof(before_sprites));
        return;
    }
    if (seat > 1) {
        row(0, seat == 3 ? 5 : 2, 43);
        if (seat == 2) row(5, 5, 77);
        row(10, seat == 3 ? 5 : 2, 113);
    }
    for (int i = 0; i < WIDTH*HEIGHT; i++)
        sprite_mask[i] |= before_sprites[i] != I_VideoBuffer[i];
}
void DG_DrawFrame(void) {
    for (int i = 0; i < WIDTH*HEIGHT; i++) {
        uint32_t c = DG_ScreenBuffer[i];
        frame[i] = 0xff000000u | ((c & 255) << 16) | (c & 0xff00) | ((c >> 16) & 255);
        overlay[i] = sprite_mask[i] || i >= WIDTH*168 ? frame[i] : 0;
    }
}
API void casino_boot(void) {
    static char *args[] = {"hellcasino","-iwad","/doom2.wad","-warp","1","-skill","2","-nosound",NULL};
    for (int i = 0; i < 15; i++) shown[i] = -1;
    singletics = true;
    wipegamestate = GS_LEVEL;
    doomgeneric_Create(8, args);
}
API int casino_tick(void) {
    doomgeneric_Tick();
    return gamestate == GS_LEVEL && players[consoleplayer].mo != NULL;
}
API uint32_t *casino_frame(int masked) { return masked ? overlay : frame; }
API void casino_table(int mode) { seat = mode; }
API void casino_card(int slot, int id) {
    if (slot >= 0 && slot < 15) shown[slot] = id == 255 ? 52 : id >= 0 && id < 52 ? id : -1;
}
static void locate(mobj_t *mo, int x, int y) {
    fixed_t fx = x * FRACUNIT, fy = y * FRACUNIT;
    if (mo->x == fx && mo->y == fy) return;
    P_UnsetThingPosition(mo);
    mo->x = fx; mo->y = fy;
    P_SetThingPosition(mo);
    mo->z = mo->floorz = mo->subsector->sector->floorheight;
    mo->ceilingz = mo->subsector->sector->ceilingheight;
}
API int casino_pose(int x, int y, double degrees) {
    player_t *p = &players[consoleplayer];
    if (!p->mo || gamestate != GS_LEVEL) return 41;
    locate(p->mo, x, y);
    p->mo->angle = (angle_t)((uint64_t)(fmod(degrees + 720.0,360.0) * (4294967296.0/360.0)));
    return (p->mo->z + p->viewheight) / FRACUNIT;
}
API void casino_peer(int slot, int x, int y, int active, unsigned int color) {
    if (gamestate != GS_LEVEL || slot < 0 || slot >= PEERS) return;
    mobj_t *mo = peers[slot];
    if (!active) {
        if (mo) P_RemoveMobj(mo);
        peers[slot] = NULL;
        return;
    }
    if (!mo) {
        mo = P_SpawnMobj(x * FRACUNIT, y * FRACUNIT, ONFLOORZ, MT_PLAYER);
        // A lobby actor is only a visual proxy and can never receive Doom damage.
        mo->flags &= ~(MF_SOLID | MF_SHOOTABLE | MF_PICKUP | MF_TRANSLATION);
        mo->flags |= (color & 3) << MF_TRANSSHIFT;
        mo->angle = ANG270;
        peers[slot] = mo;
    } else if (mo->x != x * FRACUNIT || mo->y != y * FRACUNIT) {
        mo->angle = R_PointToAngle2(mo->x, mo->y, x * FRACUNIT, y * FRACUNIT);
        if (mo->state == &states[S_PLAY]) P_SetMobjState(mo, S_PLAY_RUN1);
        locate(mo, x, y);
    } else if (mo->state >= &states[S_PLAY_RUN1] && mo->state <= &states[S_PLAY_RUN4]) P_SetMobjState(mo, S_PLAY);
}
API void casino_peer_fire(int slot) {
    if (slot >= 0 && slot < PEERS && peers[slot]) P_SetMobjState(peers[slot], S_PLAY_ATK1);
}
API void casino_fire(void) {
    player_t *p = &players[consoleplayer];
    if (!seat && p->mo) {
        p->ammo[am_clip] = 51;
        P_SetPsprite(p, ps_weapon, S_PISTOL1);
    }
}
API void casino_burst(int x, int y) {
    if (gamestate == GS_LEVEL)
        P_SpawnMobj(x * FRACUNIT, y * FRACUNIT, 42 * FRACUNIT, MT_PUFF);
}
API void casino_map(int open) {
    if (gamestate != GS_LEVEL || !!open == in_map) return;
    if (open) AM_Start(); else AM_Stop();
    in_map = !!open;
}
