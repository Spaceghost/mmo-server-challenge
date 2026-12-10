#ifndef HELLCASINO_AOI_H
#define HELLCASINO_AOI_H
#include <stdint.h>
#ifdef __SSE2__
#include <emmintrin.h>
#endif

/* In cell order, bit i selects wire row i. Only read the supplied rows,
 * including when the final cell ends at the capacity of the index. */
static inline uint32_t circle_mask(const float *xs, const float *ys, int count,
                                   float x, float y, float radius) {
    uint32_t mask = 0;
    int i = 0;
    const float squared = radius * radius;
#ifdef __SSE2__
    const __m128 cx = _mm_set1_ps(x), cy = _mm_set1_ps(y), limit = _mm_set1_ps(squared);
    for (; i + 4 <= count; i += 4) {
        __m128 dx = _mm_sub_ps(_mm_loadu_ps(xs + i), cx);
        __m128 dy = _mm_sub_ps(_mm_loadu_ps(ys + i), cy);
        __m128 d2 = _mm_add_ps(_mm_mul_ps(dx, dx), _mm_mul_ps(dy, dy));
        mask |= (uint32_t)_mm_movemask_ps(_mm_cmple_ps(d2, limit)) << i;
    }
#endif
    for (; i < count; ++i) {
        float dx = xs[i] - x, dy = ys[i] - y;
        if (dx * dx + dy * dy <= squared) mask |= UINT32_C(1) << i;
    }
    return mask;
}

static inline int first_set_bit(uint32_t mask) {
    return mask ? __builtin_ctz(mask) : 32;
}
#endif
