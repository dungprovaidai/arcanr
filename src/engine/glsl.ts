/** Shared GLSL chunks. */

export const NOISE = /* glsl */ `
float hash13(vec3 p){
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float hash12(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 hash22(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float vnoise(vec3 x){
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash13(i), hash13(i + vec3(1,0,0)), f.x),
        mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x),
        mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y),
    f.z);
}
float vnoise2(vec2 x){
  vec2 i = floor(x);
  vec2 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1,0)), f.x),
             mix(hash12(i + vec2(0,1)), hash12(i + vec2(1,1)), f.x), f.y);
}
float fbm3(vec3 p){
  float a = 0.5;
  float s = 0.0;
  for (int i = 0; i < 5; i++){
    s += a * vnoise(p);
    p = p * 2.03 + vec3(1.7, 9.2, 3.1);
    a *= 0.5;
  }
  return s;
}
float fbm2(vec2 p){
  float a = 0.5;
  float s = 0.0;
  for (int i = 0; i < 5; i++){
    s += a * vnoise2(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + vec2(3.1, 7.7);
    a *= 0.5;
  }
  return s;
}
`;

/**
 * The deep background of the other dimension, evaluated once and baked into a
 * cube map (see engine/bake.ts). A faint milky band, layered nebulae and a
 * distant spiral galaxy that acts as the destination of the camera move.
 */
export const COSMOS_BAKE = /* glsl */ `
vec3 galaxy(vec3 d){
  vec3 axis = normalize(vec3(0.16, 0.07, -1.0));
  float facing = dot(d, axis);
  if (facing < 0.0) return vec3(0.0);
  vec3 up = normalize(cross(axis, vec3(0.0, 1.0, 0.0)));
  vec3 vp = cross(up, axis);
  vec2 q = vec2(dot(d, up), dot(d, vp)) / facing / 0.1; // ~1 at disc edge (a distant object, ~6 degrees across)
  float ca = cos(0.62), sa = sin(0.62);
  q = mat2(ca, -sa, sa, ca) * q;
  q.y *= 2.1; // tilt: seen at an angle
  float r = length(q);
  float th = atan(q.y, q.x);
  float spiral = th - 3.1 * log(r + 0.04);
  float arms = pow(0.5 + 0.5 * cos(spiral * 2.0), 2.2);
  float disc = exp(-r * 2.1) * (0.35 + 0.65 * arms);
  float breakup = fbm2(q * 5.0 + 3.0);
  disc *= 0.45 + 1.1 * breakup;
  float lane = smoothstep(0.35, 0.7, fbm2(vec2(spiral * 1.3, r * 7.0)));
  disc *= 1.0 - 0.55 * lane * smoothstep(0.1, 0.5, r);
  float core = exp(-r * r * 38.0) * 1.35 + exp(-r * 7.0) * 0.18;
  vec3 col = vec3(0.42, 0.50, 1.0) * disc * 0.55;
  col += vec3(1.0, 0.62, 0.26) * (core + disc * 0.22);
  col += vec3(1.0, 0.55, 0.22) * exp(-r * 0.7) * 0.012;
  return col * smoothstep(1.4, 0.2, r) * 0.8;
}

vec3 cosmosBake(vec3 d){
  vec3 q = d * 1.55;
  float w = fbm3(q);
  float n = fbm3(q * 1.5 + w * 2.0 + 4.0);
  float dust = smoothstep(0.36, 0.9, n);
  vec3 col = vec3(0.0025, 0.004, 0.011);
  col += vec3(0.028, 0.020, 0.080) * dust * 1.25;
  col += vec3(0.004, 0.030, 0.050) * smoothstep(0.45, 0.95, fbm3(q * 2.1 - w * 1.4 + 20.0));
  float amb = smoothstep(0.58, 0.98, fbm3(q * 2.4 - w * 1.5 + 11.0));
  col += vec3(0.19, 0.070, 0.010) * amb * amb * 0.42;
  // faint galactic band
  vec3 bn = normalize(vec3(0.35, 0.88, 0.32));
  float band = exp(-pow(dot(d, bn) * 4.2, 2.0));
  float bandN = smoothstep(0.35, 0.8, fbm3(d * 4.5 + 7.0));
  col += vec3(0.075, 0.062, 0.095) * band * (0.25 + 0.75 * bandN) * 0.55;
  col *= 1.0 - 0.5 * band * smoothstep(0.55, 0.85, fbm3(d * 9.0 + 2.0));
  col += galaxy(d);
  return col;
}
`;

/** Procedural point stars as a function of direction (cheap, 2 layers). */
export const SKY_STARS = /* glsl */ `
float starLayer(vec3 d, float scale, float thr, float size, float t){
  vec3 p = d * scale;
  vec3 id = floor(p);
  vec3 f = fract(p) - 0.5;
  float h = hash13(id);
  if (h < thr) return 0.0;
  vec3 off = (vec3(hash13(id + 1.7), hash13(id + 5.3), hash13(id + 9.1)) - 0.5) * 0.55;
  float dd = length(f - off);
  float k = (h - thr) / (1.0 - thr);
  float tw = 0.74 + 0.26 * sin(t * (0.8 + k * 2.5) + k * 60.0);
  return smoothstep(size * (0.6 + k), 0.0, dd) * (0.3 + k * 0.9) * tw;
}
`;
