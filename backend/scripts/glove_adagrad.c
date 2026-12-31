/* Fast C99 + OpenMP GloVe (Pennington et al. 2014) AdaGrad trainer.
 *
 * Usage:
 *   glove_adagrad <pairs_i.bin> <pairs_j.bin> <pairs_x.bin> <out_vec.bin> \
 *                 <vocab_size> <nnz> <dim> <epochs> <seed> [lr] [x_max] [alpha]
 *
 * Binary inputs:
 *   pairs_i.bin : int32[nnz]
 *   pairs_j.bin : int32[nnz]
 *   pairs_x.bin : float32[nnz]
 * Output:
 *   out_vec.bin : float32[vocab_size * dim] (W_main + W_ctx)
 */
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>

#ifdef _OPENMP
#include <omp.h>
#endif

static inline uint64_t xorshift64(uint64_t *state) {
    uint64_t x = *state;
    x ^= x << 13;
    x ^= x >> 7;
    x ^= x << 17;
    *state = x;
    return x;
}

static inline float rand_uniform(uint64_t *state, float scale) {
    double u = (double)(xorshift64(state) >> 11) * (1.0 / 9007199254740992.0);
    return (float)((u * 2.0 - 1.0) * scale);
}

static void *must_read_file(const char *path, size_t elem_size, size_t count) {
    FILE *fp = fopen(path, "rb");
    if (!fp) {
        fprintf(stderr, "ERROR: cannot open %s\n", path);
        exit(1);
    }
    void *buf = malloc(elem_size * count);
    if (!buf) {
        fprintf(stderr, "ERROR: out of memory allocating %zu bytes\n", elem_size * count);
        fclose(fp);
        exit(1);
    }
    size_t got = fread(buf, elem_size, count, fp);
    fclose(fp);
    if (got != count) {
        fprintf(stderr, "ERROR: short read on %s (got %zu, expected %zu)\n", path, got, count);
        free(buf);
        exit(1);
    }
    return buf;
}

int main(int argc, char **argv) {
    if (argc < 10) {
        fprintf(stderr, "Usage: %s i.bin j.bin x.bin out.bin V nnz dim epochs seed [lr] [x_max] [alpha]\n", argv[0]);
        return 1;
    }

    const char *path_i = argv[1];
    const char *path_j = argv[2];
    const char *path_x = argv[3];
    const char *path_out = argv[4];
    int64_t V = strtoll(argv[5], NULL, 10);
    int64_t nnz = strtoll(argv[6], NULL, 10);
    int64_t D = strtoll(argv[7], NULL, 10);
    int epochs = atoi(argv[8]);
    uint64_t seed = (uint64_t)strtoull(argv[9], NULL, 10);
    if (seed == 0) seed = 42;
    float lr = (argc > 10) ? (float)atof(argv[10]) : 0.05f;
    float x_max = (argc > 11) ? (float)atof(argv[11]) : 100.0f;
    float alpha = (argc > 12) ? (float)atof(argv[12]) : 0.75f;

    int32_t *idx_i = (int32_t *)must_read_file(path_i, sizeof(int32_t), (size_t)nnz);
    int32_t *idx_j = (int32_t *)must_read_file(path_j, sizeof(int32_t), (size_t)nnz);
    float *vals_x = (float *)must_read_file(path_x, sizeof(float), (size_t)nnz);

    size_t VD = (size_t)(V * D);
    float *w_main = (float *)malloc(VD * sizeof(float));
    float *w_ctx = (float *)malloc(VD * sizeof(float));
    float *g_wm = (float *)malloc(VD * sizeof(float));
    float *g_wc = (float *)malloc(VD * sizeof(float));
    float *b_main = (float *)malloc((size_t)V * sizeof(float));
    float *b_ctx = (float *)malloc((size_t)V * sizeof(float));
    float *g_bm = (float *)malloc((size_t)V * sizeof(float));
    float *g_bc = (float *)malloc((size_t)V * sizeof(float));

    if (!w_main || !w_ctx || !g_wm || !g_wc || !b_main || !b_ctx || !g_bm || !g_bc) {
        fprintf(stderr, "ERROR: OOM allocating model matrices (V=%lld, D=%lld)\n", (long long)V, (long long)D);
        return 1;
    }

    uint64_t rng_state = seed ^ 0x9E3779B97F4A7C15ULL;
    float scale = 0.5f / (float)D;
    for (size_t k = 0; k < VD; k++) {
        w_main[k] = rand_uniform(&rng_state, scale);
        w_ctx[k] = rand_uniform(&rng_state, scale);
        g_wm[k] = 1.0f;
        g_wc[k] = 1.0f;
    }
    for (int64_t v = 0; v < V; v++) {
        b_main[v] = rand_uniform(&rng_state, scale);
        b_ctx[v] = rand_uniform(&rng_state, scale);
        g_bm[v] = 1.0f;
        g_bc[v] = 1.0f;
    }

    for (int ep = 0; ep < epochs; ep++) {
        double total_loss = 0.0;
        #pragma omp parallel for schedule(static) reduction(+:total_loss)
        for (int64_t p = 0; p < nnz; p++) {
            int64_t wi = (int64_t)idx_i[p];
            int64_t wj = (int64_t)idx_j[p];
            float x = vals_x[p];
            float weight = (x < x_max) ? powf(x / x_max, alpha) : 1.0f;

            size_t off_i = (size_t)(wi * D);
            size_t off_j = (size_t)(wj * D);

            float dot = b_main[wi] + b_ctx[wj];
            for (int64_t d = 0; d < D; d++) {
                dot += w_main[off_i + d] * w_ctx[off_j + d];
            }
            float diff = dot - logf(x);
            float fdiff = weight * diff;
            if (!isfinite(fdiff)) continue;
            total_loss += (double)(0.5f * fdiff * diff);

            for (int64_t d = 0; d < D; d++) {
                float tm = fdiff * w_ctx[off_j + d];
                float tc = fdiff * w_main[off_i + d];
                if (tm > 10.0f) tm = 10.0f; else if (tm < -10.0f) tm = -10.0f;
                if (tc > 10.0f) tc = 10.0f; else if (tc < -10.0f) tc = -10.0f;

                w_main[off_i + d] -= (lr / sqrtf(g_wm[off_i + d])) * tm;
                w_ctx[off_j + d] -= (lr / sqrtf(g_wc[off_j + d])) * tc;
                g_wm[off_i + d] += tm * tm;
                g_wc[off_j + d] += tc * tc;
            }

            float fb = fdiff;
            if (fb > 10.0f) fb = 10.0f; else if (fb < -10.0f) fb = -10.0f;
            b_main[wi] -= (lr / sqrtf(g_bm[wi])) * fb;
            b_ctx[wj] -= (lr / sqrtf(g_bc[wj])) * fb;
            g_bm[wi] += fb * fb;
            g_bc[wj] += fb * fb;
        }
        double avg_loss = total_loss / (double)(nnz > 0 ? nnz : 1);
        if (ep == 0 || (ep + 1) % 5 == 0 || ep == epochs - 1) {
            printf("[GloVe-C] Epoch %d/%d avg_loss=%.6f\n", ep + 1, epochs, avg_loss);
            fflush(stdout);
        }
    }

    for (size_t k = 0; k < VD; k++) {
        w_main[k] += w_ctx[k];
    }

    FILE *out = fopen(path_out, "wb");
    if (!out) {
        fprintf(stderr, "ERROR: cannot write %s\n", path_out);
        return 1;
    }
    size_t wrote = fwrite(w_main, sizeof(float), VD, out);
    fclose(out);
    if (wrote != VD) {
        fprintf(stderr, "ERROR: short write on %s\n", path_out);
        return 1;
    }

    free(idx_i); free(idx_j); free(vals_x);
    free(w_main); free(w_ctx); free(g_wm); free(g_wc);
    free(b_main); free(b_ctx); free(g_bm); free(g_bc);
    return 0;
}

