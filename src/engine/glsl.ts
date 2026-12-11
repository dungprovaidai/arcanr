/** Shared GLSL chunks. Chunks that read `uTime` expect the includer to declare it. */

export const NOISE = /* glsl */ `
float hash13(vec3 p){
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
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
float fbm3(vec3 p){
  float a = 0.5;
  float s = 0.0;
  for (int i = 0; i < 4; i++){
    s += a * vnoise(p);
    p = p * 2.03 + vec3(1.7, 9.2, 3.1);
    a *= 0.5;
  }
  return s;
}
`;

/**
 * The "other dimension": a dark, endless cosmos described purely as a function
 * of view direction. The portal window and the surrounding sky both sample it,
 * which is what makes crossing the threshold seamless.
 */
export const COSMOS = /* glsl */ `
float starLayer(vec3 d, float scale, float thr, float size){
  vec3 p = d * scale;
  vec3 id = floor(p);
  vec3 f = fract(p) - 0.5;
  float h = hash13(id);
  if (h < thr) return 0.0;
  vec3 off = (vec3(hash13(id + 1.7), hash13(id + 5.3), hash13(id + 9.1)) - 0.5) * 0.55;
  float dd = length(f - off);
  float k = (h - thr) / (1.0 - thr);
  float tw = 0.72 + 0.28 * sin(uTime * (0.8 + k * 2.5) + k * 60.0);
  return smoothstep(size * (0.6 + k), 0.0, dd) * (0.35 + k * 0.9) * tw;
}

vec3 nebula(vec3 d){
  vec3 q = d * 1.7 + vec3(0.0, uTime * 0.004, 0.0);
  float w = fbm3(q);
  float n = fbm3(q * 1.6 + w * 2.0 + 4.0);
  float dust = smoothstep(0.38, 0.9, n);
  vec3 col = vec3(0.003, 0.004, 0.011);
  col += vec3(0.030, 0.020, 0.085) * dust * 1.25;
  float amb = smoothstep(0.55, 0.98, fbm3(q * 2.4 - w * 1.5 + 11.0));
  col += vec3(0.20, 0.075, 0.010) * amb * amb * 0.5;
  return col;
}

vec3 cosmos(vec3 d){
  vec3 col = nebula(d);
  float s = starLayer(d, 38.0, 0.86, 0.07)
          + starLayer(d, 70.0, 0.90, 0.08) * 0.8
          + starLayer(d, 120.0, 0.93, 0.09) * 0.6;
  vec3 tint = mix(vec3(1.0, 0.93, 0.80), vec3(0.75, 0.85, 1.0), hash13(floor(d * 38.0)));
  col += tint * s * 0.75;
  return col;
}
`;
