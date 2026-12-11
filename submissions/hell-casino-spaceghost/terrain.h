#ifndef HELLCASINO_TERRAIN_H
#define HELLCASINO_TERRAIN_H
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

enum { TERRAIN_WIDTH = 400, TERRAIN_CELL = 25 };
/* Ground is present in every cell. Only the platform bit needs storage. */
static uint8_t cashier_platforms[TERRAIN_WIDTH][TERRAIN_WIDTH / 8];

static inline int casino_platform(int x, int y) {
    return (cashier_platforms[y][x / 8] >> (x % 8)) & 1;
}

/* The whole casino is walkable. The second free layer is the floor of a
 * cashier's exchange, where the public chip cart can set up for a minute. */
static int casino_load_terrain(void) {
    FILE *file = fopen("terrain.txt", "r");
    if (!file) { perror("terrain.txt"); return 0; }
    char row[TERRAIN_WIDTH + 3];
    const char *headers[] = {"free 3", "hotspot 2"};
    int valid = 1, platforms = 0;
    memset(cashier_platforms, 0, sizeof(cashier_platforms));
    for (int i = 0; i < 2 && valid; ++i) {
        if (!fgets(row, sizeof(row), file)) { valid = 0; break; }
        row[strcspn(row, "\r\n")] = 0;
        valid = strcmp(row, headers[i]) == 0;
    }
    for (int y = 0; y < TERRAIN_WIDTH && valid; ++y) {
        if (!fgets(row, sizeof(row), file) || strcspn(row, "\r\n") != TERRAIN_WIDTH) {
            valid = 0;
            break;
        }
        for (int x = 0; x < TERRAIN_WIDTH; ++x) {
            if (row[x] != '1' && row[x] != '3') { valid = 0; break; }
            if (row[x] == '3') {
                cashier_platforms[y][x / 8] |= (uint8_t)(1u << (x % 8));
                ++platforms;
            }
        }
    }
    int extra;
    while ((extra = fgetc(file)) == '\r' || extra == '\n') {}
    valid = valid && platforms && extra == EOF && !ferror(file);
    fclose(file);
    if (!valid) fputs("Invalid cashier platform map in terrain.txt\n", stderr);
    return valid;
}

/* The referee divides movement coordinates in f32 and hotspot draws in f64. */
static inline int casino_cell(float p) {
    int i = (int)(p / (float)TERRAIN_CELL);
    if (i < 0) return 0;
    return i < TERRAIN_WIDTH ? i : TERRAIN_WIDTH - 1;
}
static inline int casino_layer_allowed(float x, float y, uint8_t layer) {
    return layer == 0 || (layer == 1 &&
           casino_platform(casino_cell(x), casino_cell(y)));
}
static inline int casino_hotspot_allowed(double x, double y) {
    /* Seeded draws are always in [500, 9500] on both axes. */
    return casino_platform((int)(x / TERRAIN_CELL), (int)(y / TERRAIN_CELL));
}
static void casino_snap_hotspot(double *x, double *y) {
    double best = INFINITY, best_x = *x, best_y = *y;
    for (int row = 0; row < TERRAIN_WIDTH; ++row) {
        for (int col = 0; col < TERRAIN_WIDTH; ++col) {
            if (!casino_platform(col, row)) continue;
            double px = (col + 0.5) * TERRAIN_CELL, py = (row + 0.5) * TERRAIN_CELL;
            double dx = px - *x, dy = py - *y;
            double distance = sqrt(dx * dx + dy * dy);
            if (distance < best) { best = distance; best_x = px; best_y = py; }
        }
    }
    *x = best_x;
    *y = best_y;
}
#endif
