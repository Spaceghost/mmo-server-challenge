#ifndef HELLCASINO_AOI_H
#define HELLCASINO_AOI_H
#include <stdint.h>

/* Resolve once for the whole port job so its inlined visibility and packing
 * loops can use the host's vector and bit-count instructions together. */
#if defined(__x86_64__) && defined(__ELF__) && defined(__GLIBC__) && \
    defined(__GNUC__) && !defined(__clang__) && __GNUC__ >= 11
#define HELL_FANOUT_ATTRIBUTES flatten, target_clones("arch=x86-64-v3", "default")
#else
#define HELL_FANOUT_ATTRIBUTES
#endif

#ifdef __SSE2__
#include <immintrin.h>
#endif

/* Bit i selects wire row i. The fallback reads only the supplied rows. */
static inline uint32_t circle_mask_base(const float *xs, const float *ys, int count,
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

#if defined(__SSE2__) && (defined(__GNUC__) || defined(__clang__))
/* Coordinates has seven extra floats after the last legal index. Read
 * the final vector unconditionally, then discard lanes outside the span. */
__attribute__((target("avx2")))
static inline uint32_t strip_mask_avx2(const float *xs, const float *ys, int count,
                                 float x, float y, float radius) {
    const __m256 cx = _mm256_set1_ps(x), cy = _mm256_set1_ps(y);
    const __m256 limit = _mm256_set1_ps(radius * radius);
    uint32_t mask = 0;
    int i = 0;
    for (; i < count; i += 8) {
        __m256 dx = _mm256_sub_ps(_mm256_loadu_ps(xs + i), cx);
        __m256 dy = _mm256_sub_ps(_mm256_loadu_ps(ys + i), cy);
        __m256 d2 = _mm256_add_ps(_mm256_mul_ps(dx, dx), _mm256_mul_ps(dy, dy));
        mask |= (uint32_t)_mm256_movemask_ps(_mm256_cmp_ps(d2, limit, _CMP_LE_OQ)) << i;
    }
    return mask & (UINT32_MAX >> (32-count));
}
#endif

static inline uint32_t strip_mask(const float *xs, const float *ys, int count,
                                   float x, float y, float radius) {
    if (count <= 0) return 0;
#if defined(__SSE2__) && (defined(__GNUC__) || defined(__clang__))
# if !defined(__AVX2__)
    if (__builtin_cpu_supports("avx2"))
# endif
        return strip_mask_avx2(xs, ys, count, x, y, radius);
#endif
    return circle_mask_base(xs, ys, count, x, y, radius);
}

static inline void warm_session(const void *p) {
    __builtin_prefetch(p, 0, 3);
    __builtin_prefetch((const char *)p + 64, 0, 3);
}

static inline int first_set_bit(uint32_t mask) {
    return mask ? __builtin_ctz(mask) : 32;
}
#endif
