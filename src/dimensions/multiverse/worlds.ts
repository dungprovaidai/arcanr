import type { WorldKind } from "../../content/projects";

export const WORLD_INDEX: Record<WorldKind, number> = { orbit: 0, crystal: 1, tide: 2, lattice: 3, bloom: 4 };

/**
 * The miniature worlds seen through the portals. Each is a small procedural scene drawn in the portal's
 * fragment shader. They all take the position inside the disc (`q`, radius 1), the view direction through
 * the portal (`dir`, which gives true window parallax between depth layers), time and the portal accent.
 * Requires the shared NOISE chunk (hash12, hash22, vnoise2).
 */
export const WORLDS_GLSL = /* glsl */ `
vec2 par(vec2 q, vec3 dir, float d){ return q + dir.xy / max(-dir.z, 0.3) * d; }
float fb(vec2 p){
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 3; i++){ s += a * vnoise2(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return s;
}
vec3 starsLayer(vec2 p, float scale, float t, float density){
  vec2 g = p * scale; vec2 id = floor(g); vec2 f = fract(g) - 0.5;
  float h = hash12(id); vec2 o = (hash22(id) - 0.5) * 0.6;
  float st = step(density, h) * smoothstep(0.09, 0.0, length(f - o)) * (0.55 + 0.45 * sin(t * (1.0 + h * 3.0) + h * 30.0));
  return vec3(0.8, 0.86, 1.0) * st;
}

// 0 — a small star and the bodies that circle it
vec3 wOrbit(vec2 q, vec3 dir, float t, vec3 ac){
  vec2 p1 = par(q, dir, 0.9);
  vec3 col = vec3(0.004, 0.006, 0.016);
  col += starsLayer(p1, 7.0, t, 0.8) * 0.9 + starsLayer(par(q, dir, 1.4), 12.0, t, 0.86) * 0.6;
  col += ac * 0.14 * fb(p1 * 1.6 + vec2(3.0, 1.0)) * fb(p1 * 2.0 + t * 0.03);
  vec2 p2 = par(q, dir, 0.35);
  float r = length(p2);
  col += mix(ac, vec3(1.0, 0.95, 0.8), 0.55) * exp(-r * r * 20.0) * 1.5 + ac * exp(-r * 3.4) * 0.2;
  for (int i = 0; i < 3; i++){
    float fi = float(i);
    vec2 pp = par(q, dir, 0.3 + fi * 0.06);
    float a = 0.3 + fi * 0.2, b = a * (0.5 + 0.1 * fi);
    float tl = 0.5 + fi * 0.9;
    mat2 R = mat2(cos(tl), -sin(tl), sin(tl), cos(tl));
    vec2 e = R * pp;
    float d = abs(length(e / vec2(a, b)) - 1.0) * b;
    col += ac * exp(-d * d * 7000.0) * 0.4;
    float ang = t * (0.55 - fi * 0.14) + fi * 2.1;
    float dd = length(e - vec2(a * cos(ang), b * sin(ang)));
    col += (vec3(1.0, 0.9, 0.75) * exp(-dd * dd * 2600.0) * 1.3 + ac * exp(-dd * 18.0) * 0.18) * (1.0 - fi * 0.15);
  }
  return col;
}

// 1 — a cavern of faceted, breathing cells
vec3 wCrystal(vec2 q, vec3 dir, float t, vec3 ac){
  vec2 p = par(q, dir, 0.55) * 3.0;
  vec2 ip = floor(p), fp = fract(p);
  float d1 = 8.0, d2 = 8.0; vec2 cid = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++){
    vec2 g = vec2(float(i), float(j));
    vec2 o = hash22(ip + g); o = 0.5 + 0.5 * sin(t * 0.35 + 6.2831 * o);
    vec2 r = g + o - fp; float d = dot(r, r);
    if (d < d1){ d2 = d1; d1 = d; cid = ip + g; } else if (d < d2) d2 = d;
  }
  float edge = smoothstep(0.0, 0.07, sqrt(d2) - sqrt(d1));
  float h = hash12(cid);
  float facet = 0.5 + 0.5 * sin(h * 40.0 + t * 0.5 + (q.x * 1.3 + q.y) * 2.0);
  vec3 col = mix(vec3(0.008, 0.01, 0.03), ac * 0.45, h * h) * (0.35 + 0.9 * facet);
  col += ac * (1.0 - edge) * 1.05 + vec3(1.0, 0.92, 0.82) * pow(1.0 - edge, 4.0) * 0.5;
  vec2 p2 = par(q, dir, 1.3);
  col += ac * 0.16 * fb(p2 * 2.2 + t * 0.05) * fb(p2 * 3.1 - 4.0);
  return col;
}

// 2 — layered waves under a low, banded sun
vec3 wTide(vec2 q, vec3 dir, float t, vec3 ac){
  vec2 p = par(q, dir, 0.25);
  vec3 col = mix(vec3(0.015, 0.008, 0.035), ac * 0.5, smoothstep(-0.2, 0.7, p.y) * 0.75);
  col += starsLayer(par(q, dir, 1.2), 9.0, t, 0.9) * smoothstep(0.1, 0.6, p.y);
  vec2 sc = vec2(0.0, 0.14);
  float ds = length(p - sc);
  float band = smoothstep(0.0, 0.05, sin((p.y - sc.y) * 80.0 - t * 0.4)) * step(p.y, sc.y) + step(sc.y, p.y);
  col += mix(ac, vec3(1.0, 0.92, 0.72), 0.65) * smoothstep(0.3, 0.28, ds) * band * 1.4 + ac * exp(-ds * 3.5) * 0.25;
  for (int i = 0; i < 4; i++){
    float fi = float(i);
    vec2 pw = par(q, dir, 0.22 + fi * 0.2);
    float y0 = -0.05 - fi * 0.19;
    float w = y0 + 0.045 * sin(pw.x * (3.0 + fi * 1.4) + t * (0.6 + fi * 0.25) + fi * 2.0) + 0.018 * sin(pw.x * 9.0 - t * 1.1 + fi);
    float m = smoothstep(0.012, -0.012, pw.y - w);
    vec3 wc = mix(vec3(0.008, 0.008, 0.025), ac * 0.4, 0.18 + 0.16 * fi);
    float refl = exp(-pow((pw.x - sc.x) * 3.0, 2.0)) * (0.5 + 0.5 * sin(pw.y * 90.0 + t * 2.0 + fi * 5.0)) * 0.35 * m;
    col = mix(col, wc * (0.55 + 0.12 * fi) + ac * refl, m);
    col += ac * exp(-abs(pw.y - w) * 70.0) * 0.45;
  }
  return col;
}

// 3 — a corridor of square gates that never ends
vec3 wLattice(vec2 q, vec3 dir, float t, vec3 ac){
  vec2 p = par(q, dir, 0.9);
  float d = max(abs(p.x), abs(p.y));
  float z = 0.32 / max(d, 0.015);
  float f = fract(z * 0.9 - t * 0.45);
  float ring = smoothstep(0.1, 0.0, f) * exp(-z * 0.1);
  float diag = exp(-pow((abs(p.x) - abs(p.y)) * 9.0, 2.0)) * exp(-z * 0.12);
  float grid = smoothstep(0.045, 0.0, abs(fract(z * 0.9 - t * 0.45 + 0.5) - 0.5)) * 0.0;
  vec3 col = vec3(0.004, 0.007, 0.014);
  col += ac * (ring * 1.3 + diag * 0.18 + grid);
  col += vec3(1.0, 0.92, 0.8) * ring * ring * 0.25;
  vec2 cell = floor(vec2(atan(p.y, p.x) * 6.0, z * 0.9 - t * 0.45));
  float h = hash12(cell);
  col += ac * step(0.93, h) * ring * 1.2;
  col += mix(ac, vec3(1.0, 0.9, 0.75), 0.6) * exp(-d * d * 14.0) * 0.55;
  return col;
}

// 4 — a slow kaleidoscopic flower
vec3 wBloom(vec2 q, vec3 dir, float t, vec3 ac){
  vec2 p = par(q, dir, 0.3);
  float r = length(p), a = atan(p.y, p.x);
  vec3 col = vec3(0.005, 0.006, 0.015);
  col += ac * 0.1 * fb(par(q, dir, 1.0) * 2.0 + t * 0.04);
  for (int i = 0; i < 4; i++){
    float fi = float(i);
    float n = 6.0 + fi * 2.0;
    float rot = t * (0.12 + 0.05 * fi) * (mod(fi, 2.0) * 2.0 - 1.0);
    float k = abs(cos((a + rot) * n * 0.5));
    float rad = (0.22 + 0.16 * fi) * (0.6 + 0.4 * k);
    float d = abs(r - rad);
    col += ac * exp(-d * d * (520.0 - fi * 80.0)) * (0.5 + 0.15 * fi) * (0.65 + 0.35 * sin(t * 0.8 + fi));
    col += vec3(1.0, 0.9, 0.75) * exp(-d * d * 4000.0) * k * 0.18;
  }
  col += mix(ac, vec3(1.0, 0.9, 0.7), 0.6) * exp(-r * r * 34.0) * 1.3;
  col += ac * 0.07 * smoothstep(0.9, 0.0, r) * (0.5 + 0.5 * cos(a * 8.0 + t));
  return col;
}
`;
