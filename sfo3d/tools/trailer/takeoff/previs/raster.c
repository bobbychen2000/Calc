// Small software rasteriser of the previs (previs.py): z-buffer, nearest texture, one light. gcc -O3 -march=native -fopenmp -shared -fPIC raster.c -o raster.so -lm
#include <math.h>
#include <stdint.h>
#include <string.h>
#include <stdlib.h>
typedef struct { float p[3], d[3], r[3], u[3], k; int W, H; float sun[3]; } Cam;          // k = pixels per unit slope
static inline float dot(const float *a, const float *b) { return a[0]*b[0] + a[1]*b[1] + a[2]*b[2]; }
void clear(const Cam *c, uint8_t *img, float *z, const uint8_t *map, int mw, int mh, float x0, float z0, float st, float gy) {   // sky, water / land, aerial picture
  #pragma omp parallel for schedule(static)
  for (int j = 0; j < c->H; j++) for (int i = 0; i < c->W; i++) { float a = (i + 0.5f - c->W * 0.5f) / c->k, b = (c->H * 0.5f - j - 0.5f) / c->k, v[3]; for (int q = 0; q < 3; q++) v[q] = c->d[q] + a * c->r[q] + b * c->u[q];
    uint8_t *o = img + 3 * (j * c->W + i); z[j * c->W + i] = 1e9f; float l = sqrtf(dot(v, v)), e = v[1] / l;
    if (e < -1e-5f && c->p[1] > gy) { float t = (gy - c->p[1]) / v[1]; float x = c->p[0] + v[0] * t, y = c->p[2] + v[2] * t; if (t < 6e4f) { z[j * c->W + i] = t; int mx = (int)((x - x0) / st), my = (int)((y - z0) / st); const uint8_t *s; static const uint8_t bay[3] = {120, 128, 122};
        if (mx >= 0 && my >= 0 && mx < mw && my < mh) s = map + 3 * ((size_t)my * mw + mx); else s = bay; float h = 1 - expf(-t / 9000); for (int q = 0; q < 3; q++) o[q] = (uint8_t)(s[q] * (1 - h) + 200 * h); continue; } }
    float g = e < 0 ? 0 : e; g = powf(g, 0.5f); o[0] = 225 - 60 * g; o[1] = 215 - 90 * g; o[2] = 205 - 120 * g; }
}
// tris: n * 9 floats (world), col: n * 3 bytes or uv: n * 6 floats with a texture; two-sided
void tris(const Cam *c, uint8_t *img, float *zb, const float *T, int n, const uint8_t *col, const float *uv, const uint8_t *tex, int tw, int th) {
  int bands = 8; 
  #pragma omp parallel for schedule(dynamic,1)
  for (int bd = 0; bd < bands; bd++) { int y0b = c->H * bd / bands, y1b = c->H * (bd + 1) / bands;
  for (int t = 0; t < n; t++) { const float *P = T + 9 * t; float V[4][5]; float in[3][5]; int k = 0; float vz[3];
    for (int q = 0; q < 3; q++) { float d[3] = {P[3*q] - c->p[0], P[3*q+1] - c->p[1], P[3*q+2] - c->p[2]}; in[q][0] = dot(d, c->r); in[q][1] = dot(d, c->u); in[q][2] = vz[q] = dot(d, c->d); in[q][3] = uv ? uv[6*t+2*q] : 0; in[q][4] = uv ? uv[6*t+2*q+1] : 0; }
    const float N = 0.15f; if (vz[0] < N && vz[1] < N && vz[2] < N) continue;
    for (int q = 0; q < 3; q++) { float *a = in[q], *b = in[(q + 1) % 3]; if (a[2] >= N) memcpy(V[k++], a, 20); if ((a[2] >= N) != (b[2] >= N)) { float s = (N - a[2]) / (b[2] - a[2]); for (int w = 0; w < 5; w++) V[k][w] = a[w] + (b[w] - a[w]) * s; k++; } }
    float S[4][2]; float lo = 1e9, hi = -1e9; for (int q = 0; q < k; q++) { S[q][0] = c->W * 0.5f + V[q][0] / V[q][2] * c->k; S[q][1] = c->H * 0.5f - V[q][1] / V[q][2] * c->k; if (S[q][1] < lo) lo = S[q][1]; if (S[q][1] > hi) hi = S[q][1]; } if (hi < y0b || lo > y1b) continue;
    float e1[3] = {P[3]-P[0],P[4]-P[1],P[5]-P[2]}, e2[3] = {P[6]-P[0],P[7]-P[1],P[8]-P[2]}, nn[3] = {e1[1]*e2[2]-e1[2]*e2[1], e1[2]*e2[0]-e1[0]*e2[2], e1[0]*e2[1]-e1[1]*e2[0]}; float ln = sqrtf(dot(nn, nn)); if (ln < 1e-9f) continue; float vd[3] = {c->p[0]-P[0], c->p[1]-P[1], c->p[2]-P[2]}; float sg = dot(nn, vd) < 0 ? -1 : 1; float li = sg * dot(nn, c->sun) / ln; float up = sg * nn[1] / ln; float L = 0.50f + 0.10f * up + 0.55f * (li > 0 ? li : 0);
    for (int f = 1; f + 1 < k; f++) { int id[3] = {0, f, f + 1}; float x[3], y[3], iz[3], uu[3], vv[3]; for (int q = 0; q < 3; q++) { x[q] = S[id[q]][0]; y[q] = S[id[q]][1]; iz[q] = 1 / V[id[q]][2]; uu[q] = V[id[q]][3] * iz[q]; vv[q] = V[id[q]][4] * iz[q]; }
      float A = (x[1]-x[0])*(y[2]-y[0]) - (x[2]-x[0])*(y[1]-y[0]); if (fabsf(A) < 1e-6f) continue; float mnx = fminf(x[0], fminf(x[1], x[2])), mxx = fmaxf(x[0], fmaxf(x[1], x[2])), mny = fminf(y[0], fminf(y[1], y[2])), mxy = fmaxf(y[0], fmaxf(y[1], y[2]));
      int ix0 = mnx < 0 ? 0 : (int)mnx, ix1 = mxx > c->W - 1 ? c->W - 1 : (int)mxx, iy0 = mny < y0b ? y0b : (int)mny, iy1 = mxy > y1b - 1 ? y1b - 1 : (int)mxy;
      for (int j = iy0; j <= iy1; j++) for (int i = ix0; i <= ix1; i++) { float px = i + 0.5f, py = j + 0.5f; float w0 = ((x[1]-px)*(y[2]-py) - (x[2]-px)*(y[1]-py)) / A, w1 = ((x[2]-px)*(y[0]-py) - (x[0]-px)*(y[2]-py)) / A, w2 = 1 - w0 - w1; if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        float z = 1 / (w0*iz[0] + w1*iz[1] + w2*iz[2]); int o = j * c->W + i; if (z >= zb[o]) continue; const uint8_t *s; if (uv) { float a = (w0*uu[0]+w1*uu[1]+w2*uu[2])*z, b = (w0*vv[0]+w1*vv[1]+w2*vv[2])*z; int tx = (int)(a * tw), ty = (int)(b * th); tx = ((tx % tw) + tw) % tw; ty = ((ty % th) + th) % th; s = tex + 3 * (ty * tw + tx); } else s = col + 3 * t;
        zb[o] = z; float h = 1 - expf(-z / 14000); for (int q = 0; q < 3; q++) { float v = s[q] * L; v = v * (1 - h) + 205 * h; img[3*o+q] = v > 255 ? 255 : (uint8_t)v; } } } } }
}
