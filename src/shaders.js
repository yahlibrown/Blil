// GLSL for every pass. Light is carried in two linear channels all the way through:
// R = light that will print in colour 1, G = light that will print in colour 2.
// Colour itself only appears in the last pass (GRADE).

const GLSL_HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

const GLSL_NOISE = `
uint pcg(uint v) {
  uint s = v * 747796405u + 2891336453u;
  uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
float hash(ivec2 c) {
  return float(pcg(uint(c.x + 32768) + pcg(uint(c.y + 32768)))) / 4294967295.0;
}
float vnoise(vec2 p) {
  ivec2 i = ivec2(floor(p));
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + ivec2(1, 0)), f.x),
             mix(hash(i + ivec2(0, 1)), hash(i + ivec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) {
    s += a * vnoise(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 17.3;
    a *= 0.5;
  }
  return s / 0.9375;
}
`;

const SHADERS = {
  FULLSCREEN_VS: GLSL_HEAD + `
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`,

  // Backdrop: a lit wall, clouds, or folds of cloth.
  BASE_FS: GLSL_HEAD + GLSL_NOISE + `
in vec2 vUv;
out vec4 o;
uniform vec2 uHalf, uSeed;
uniform vec4 uBase;      // level, gradient, cloud, folds
uniform vec3 uFold;      // angle, frequency, warp
uniform float uLightAng, uTintAng;
void main() {
  vec2 p = (vUv * 2.0 - 1.0) * uHalf;
  float n = fbm(p * 0.8 + uSeed);
  float m = fbm(p * 1.3 + uSeed.yx + n * 1.5);
  float grad = dot(p, vec2(cos(uLightAng), sin(uLightAng)));
  float L = uBase.x * max(0.05, 1.0 + uBase.y * grad);
  L *= mix(1.0, smoothstep(0.2, 0.8, m) * 1.8, uBase.z);
  float c = dot(p, vec2(cos(uFold.x), sin(uFold.x)));
  float drape = vnoise(p * 0.9 + uSeed + 40.0) + 0.35 * vnoise(p * 2.1 + uSeed + 70.0);
  float f = 0.5 + 0.5 * sin(c * uFold.y + drape * uFold.z);
  L += uBase.w * (f * f * 1.1 + pow(f, 9.0) * 0.8) * (0.25 + m);
  float k = smoothstep(-0.9, 0.9, dot(p, vec2(cos(uTintAng), sin(uTintAng))) + (m - 0.5) * 2.0);
  o = vec4(L * (1.0 - k), L * k, 0.0, 1.0);
}`,

  // Soft capsules and ellipses, instanced.
  PRIM_VS: GLSL_HEAD + `
layout(location = 0) in vec4 a;  // x, y, rotation, type (0 capsule, 1 ellipse)
layout(location = 1) in vec4 b;  // half length, radius, softness, shading
layout(location = 2) in vec3 c;  // light, tint, additive
uniform vec2 uHalf;
out vec2 vP;
flat out vec4 vB;
flat out vec3 vC;
flat out float vType;
void main() {
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  float ex = b.x + b.z + (a.w < 0.5 ? b.y : 0.0);
  vP = q * vec2(ex, b.y + b.z);
  vB = b; vC = c; vType = a.w;
  float s = sin(a.z), k = cos(a.z);
  vec2 w = a.xy + vec2(vP.x * k - vP.y * s, vP.x * s + vP.y * k);
  gl_Position = vec4(w / uHalf, 0.0, 1.0);
}`,
  PRIM_FS: GLSL_HEAD + `
in vec2 vP;
flat in vec4 vB;
flat in vec3 vC;
flat in float vType;
out vec4 o;
void main() {
  float d;
  if (vType < 0.5) {
    vec2 q = vP;
    q.x -= clamp(q.x, -vB.x, vB.x);
    d = length(q) - vB.y;
  } else {
    d = (length(vP / vB.xy) - 1.0) * min(vB.x, vB.y);
  }
  float a = 1.0 - smoothstep(-vB.z, vB.z, d);
  float L = vC.x * max(0.0, 1.0 + vB.w * vP.y / vB.y);
  o = vec4(L * (1.0 - vC.y) * a, L * vC.y * a, 0.0, a * (1.0 - vC.z));
}`,

  // Warp the drawing, lay the photograph over it, let highlights go beyond white.
  COMPOSE_FS: GLSL_HEAD + GLSL_NOISE + `
in vec2 vUv;
out vec4 o;
uniform sampler2D uScene, uPhoto;
uniform vec2 uHalf, uSeed, uPhotoHalf, uPhotoPos;
uniform float uWarp, uPhotoMix, uBurn, uTintAng;
void main() {
  vec2 p = (vUv * 2.0 - 1.0) * uHalf;
  vec2 d = vec2(fbm(p * 1.1 + uSeed + 5.2), fbm(p * 1.1 + uSeed.yx + 9.7)) - 0.5;
  d += 0.35 * (vec2(fbm(p * 3.1 + uSeed + 31.0), fbm(p * 3.1 + uSeed + 57.0)) - 0.5);
  vec2 q = p + d * uWarp * 1.3;
  vec2 s = texture(uScene, q / uHalf * 0.5 + 0.5).rg;
  if (uPhotoMix > 0.0) {
    vec2 u = (p + d * uWarp * 0.5 - uPhotoPos) / uPhotoHalf * 0.5 + 0.5;
    vec3 c = pow(texture(uPhoto, vec2(u.x, 1.0 - u.y)).rgb, vec3(2.2));
    float L = dot(c, vec3(0.25, 0.6, 0.15));
    float g = dot(p, vec2(cos(uTintAng), sin(uTintAng)));
    float k = clamp(0.5 - (c.r - c.b) * 1.4 + g * 0.3, 0.0, 1.0);
    s = mix(s, vec2(L * (1.0 - k), L * k), uPhotoMix);
  }
  float L = s.r + s.g;
  s *= 1.0 + uBurn * 7.0 * pow(min(L, 1.0), 5.0);
  o = vec4(s, 0.0, 1.0);
}`,

  // One long exposure: the camera travels along uPath while the shutter is open.
  MOTION_FS: GLSL_HEAD + `
#define N 96
in vec2 vUv;
out vec4 o;
uniform sampler2D uTex;
uniform vec4 uPath[N];   // x, y, rotation, weight
uniform vec2 uHalf, uFrame;
uniform float uZoom, uLod, uFlash;
void main() {
  vec2 p = (vUv * 2.0 - 1.0) * uFrame;
  vec2 acc = vec2(0.0);
  for (int i = 0; i < N; i++) {
    vec4 s = uPath[i];
    float c = cos(s.z), k = sin(s.z);
    float z = 1.0 + uZoom * (float(i) / float(N - 1) - 0.5);
    vec2 q = vec2(p.x * c - p.y * k, p.x * k + p.y * c) * z + s.xy;
    acc += textureLod(uTex, q / uHalf * 0.5 + 0.5, uLod).rg * s.w;
  }
  vec2 still = textureLod(uTex, p / uHalf * 0.5 + 0.5, 0.0).rg;
  o = vec4(mix(acc, still, uFlash), 0.0, 1.0);
}`,

  BLUR_FS: GLSL_HEAD + `
in vec2 vUv;
out vec4 o;
uniform sampler2D uTex;
uniform vec2 uStep;
uniform float uLod;
void main() {
  vec2 acc = vec2(0.0);
  float w = 0.0;
  for (int i = -16; i <= 16; i++) {
    float x = float(i) / 16.0 * 3.0;
    float g = exp(-0.5 * x * x);
    acc += textureLod(uTex, vUv + uStep * float(i), uLod).rg * g;
    w += g;
  }
  o = vec4(acc / w, 0.0, 1.0);
}`,

  // Measures the exposure once per draw, so any scene or photo lands in range.
  GRADE_VS: GLSL_HEAD + `
uniform sampler2D uSoft, uGlow;
uniform float uExposure, uGlowAmt;
uniform vec4 uTypeBox, uTypeBox2;   // where each block of words sits, in uv
out vec2 vUv;
flat out vec2 vBehind;   // how bright the picture is behind each
flat out vec4 vStats;  // black point, white point, mean tint, film knee
// Average tone of the picture inside a box.
float behind(vec4 box, float lod) {
  float sum = 0.0;
  for (int i = 0; i < 25; i++) {
    vec2 u = mix(box.xy, box.zw, (vec2(i % 5, i / 5) + 0.5) / 5.0);
    vec2 t = textureLod(uSoft, u, max(lod, 0.0)).rg + textureLod(uGlow, u, 0.0).rg * uGlowAmt;
    float L = t.r + t.g;
    float x = max(0.0, L / (L + vStats.w) - vStats.x) / max(vStats.y - vStats.x, 0.08);
    sum += 1.0 - exp(-x * exp2(uExposure) * 1.15);
  }
  return sum / 25.0;
}
void main() {
  ivec2 full = textureSize(uSoft, 0);
  int lod = max(0, int(ceil(log2(float(max(full.x, full.y)) / 24.0))));
  ivec2 n = textureSize(uSoft, lod);
  float c = float(n.x * n.y);
  vec2 sum = vec2(0.0);
  for (int y = 0; y < n.y; y++) for (int x = 0; x < n.x; x++) sum += texelFetch(uSoft, ivec2(x, y), lod).rg;
  // Film shoulder: light far above the average is squeezed, so bright areas keep their shape.
  float knee = max((sum.r + sum.g) / c * 1.6, 1e-5);
  float s = 0.0, s2 = 0.0, lo = 1e9, hi = 0.0;
  for (int y = 0; y < n.y; y++) for (int x = 0; x < n.x; x++) {
    vec2 t = texelFetch(uSoft, ivec2(x, y), lod).rg;
    float L = t.r + t.g;
    L = L / (L + knee);
    s += L; s2 += L * L;
    lo = min(lo, L); hi = max(hi, L);
  }
  float mean = s / c, sd = sqrt(max(0.0, s2 / c - mean * mean));
  vStats = vec4(max(lo, mean - 1.7 * sd), min(hi, mean + 2.1 * sd), sum.g / max(sum.r + sum.g, 1e-5), knee);
  vBehind = vec2(behind(uTypeBox, float(lod) - 1.0), behind(uTypeBox2, float(lod) - 1.0));
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`,
  GRADE_FS: GLSL_HEAD + GLSL_NOISE + `
in vec2 vUv;
flat in vec4 vStats;
flat in vec2 vBehind;
uniform vec4 uTypeBox, uTypeBox2;
out vec4 o;
uniform sampler2D uSoft, uGlow, uHaze, uType, uTypeHalo;
uniform vec2 uTypeScale;
uniform vec4 uTypeMix;   // opacity, halo, gain for thin smears, auto contrast
uniform vec2 uTypeTone;  // tone, tint (tint < 0 keeps the picture's)
uniform vec2 uFrame, uDrift;
uniform vec3 uShadow, uInkA, uInkB, uPaper;   // OKLab
uniform float uExposure, uContrast, uFade, uGlowAmt, uHazeAmt;
uniform float uSplit, uEdges, uGrain, uGrainSize;
uniform vec4 uLeak;      // x, y, tint, amount
uniform float uGrainSeed;
vec3 toSrgb(vec3 c) {
  float l = c.x + 0.3963377774 * c.y + 0.2158037573 * c.z;
  float m = c.x - 0.1055613458 * c.y - 0.0638541728 * c.z;
  float s = c.x - 0.0894841775 * c.y - 1.2914855480 * c.z;
  l = l * l * l; m = m * m * m; s = s * s * s;
  vec3 r = vec3(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
               -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
               -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s);
  r = clamp(r, 0.0, 1.0);
  return mix(12.92 * r, 1.055 * pow(r, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, r));
}
float boxDistance(vec2 p, vec4 b) {
  return length(max(max(b.xy - p, p - b.zw), 0.0));
}
void main() {
  vec2 p = (vUv * 2.0 - 1.0) * uFrame;
  // The two colour plates slip apart.
  vec2 v = vec2(texture(uSoft, vUv - uDrift).r, texture(uSoft, vUv + uDrift).g);
  vec2 glow = texture(uGlow, vUv).rg, haze = texture(uHaze, vUv).rg;
  v = mix(v, haze, uHazeAmt * 0.7) + glow * uGlowAmt;

  float L = v.r + v.g;
  float k = v.g / max(L, 1e-5) - vStats.z;
  L = L / (L + vStats.w);
  float range = max(vStats.y - vStats.x, 0.08);
  float x = max(0.0, (L - vStats.x) / range);

  float leak = uLeak.w * exp(-dot(p - uLeak.xy, p - uLeak.xy) * 1.1);
  x += leak * 1.6;
  k += (uLeak.z - 0.5) * min(leak * 1.5, 1.0);

  float r = dot(p / uFrame, p / uFrame) * 0.5;
  x *= exp2(uExposure);
  x = uEdges > 0.0 ? x * mix(1.0, 0.25, uEdges * r) : x - uEdges * r * 1.8;

  float t = 1.0 - exp(-x * 1.15);
  t = (t - 0.5) * uContrast + 0.5;
  t = mix(t, 0.34 + 0.66 * t, uFade);

  float word = 0.0, tone = uTypeTone.x;
  if (uTypeMix.x > 0.0) {
    float w = texture(uType, (vUv - 0.5) * uTypeScale + 0.5).r;
    w = w * (1.0 + uTypeMix.z) / (1.0 + uTypeMix.z * w);
    float halo = texture(uTypeHalo, vUv).r;
    word = clamp(1.0 - (1.0 - w) * (1.0 - min(halo * uTypeMix.y * 1.5, 1.0)), 0.0, 1.0) * uTypeMix.x;
    if (uTypeMix.w > 0.5) {
      bool far = boxDistance(vUv, uTypeBox2) < boxDistance(vUv, uTypeBox);
      tone = (far ? vBehind.y : vBehind.x) > 0.44 ? 0.0 : 1.0;
    }
    t = mix(t, tone, word);
  }

  float cells = 760.0 / uGrainSize;
  float g = vnoise(p * cells + uGrainSeed) + vnoise(p.yx * cells * 0.83 + uGrainSeed * 1.7 + 91.0)
          + 0.5 * vnoise(p * cells * 0.37 + 211.0 + uGrainSeed) - 1.25;
  float tt = clamp(t, 0.0, 1.0);
  t += uGrain * 0.42 * g * (0.35 + 2.6 * tt * (1.0 - tt));
  t = clamp(t, 0.0, 1.0);

  float kk = smoothstep(-0.32, 0.32, k + uGrain * 0.05 * g) * uSplit;
  if (uTypeTone.y >= 0.0) kk = mix(kk, uTypeTone.y, word);
  vec3 ink = mix(uInkA, uInkB, kk);
  vec3 c = mix(uShadow, ink, smoothstep(0.0, 0.52, t));
  c = mix(c, uPaper, smoothstep(0.42, 1.04, t));
  float dither = (hash(ivec2(gl_FragCoord.xy)) - 0.5) / 255.0;
  o = vec4(toSrgb(c) + dither, 1.0);
}`,
};
