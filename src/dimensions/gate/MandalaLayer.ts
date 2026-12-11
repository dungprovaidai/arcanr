import * as THREE from "three";
import type { ExperienceState } from "../../engine/types";
import {
  GATE_SCALE,
  RUNES,
  layerOuterRadius,
  type LayerCfg,
  type MandalaEl,
  type PolyEl,
  type RingEl,
  type RosetteEl,
  type RuneEl,
  type TickEl,
} from "./config";

const MAXR = 8;
const MAXP = 3;
const MAXT = 2;
const MAXU = 2;
const MAXS = 1;
const MAXN = 16;
const RUNE_W = 1.4; // horizontal stretch of the rune lattice

// rune alphabet → GLSL constant tables
const MAXSEG = 6;
const runeTable = (() => {
  const vals: string[] = [];
  const counts: number[] = [];
  const f = (n: number) => n.toFixed(2);
  for (const g of RUNES) {
    counts.push(g.length);
    for (let j = 0; j < MAXSEG; j++) {
      const s = g[j] ?? [0, 0, 0, 0];
      vals.push(`vec4(${f(s[0] * RUNE_W)},${f(s[1])},${f(s[2] * RUNE_W)},${f(s[3])})`);
    }
  }
  return `
const int NG = ${RUNES.length};
const vec4 RS[${vals.length}] = vec4[${vals.length}](${vals.join(",")});
const int RN[${counts.length}] = int[${counts.length}](${counts.join(",")});
`;
})();

const vert = /* glsl */ `
varying vec2 vP;
void main(){
  vP = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const frag = /* glsl */ `
precision highp float;
varying vec2 vP;

uniform float uClock;
uniform float uTime;
uniform float uGlobal;
uniform float uPulse;
uniform float uPulseAmp;
uniform float uInnerMask;
uniform float uFlow;
uniform float uCharge;
uniform int uNR;
uniform int uNP;
uniform int uNT;
uniform int uNU;
uniform int uNS;
uniform vec4 uRA[${MAXR}];
uniform vec4 uRB[${MAXR}];
uniform vec4 uPA[${MAXP}];
uniform vec4 uPB[${MAXP}];
uniform vec4 uTA[${MAXT}];
uniform vec4 uTB[${MAXT}];
uniform vec4 uUA[${MAXU}];
uniform vec4 uUB[${MAXU}];
uniform vec4 uSA[${MAXS}];
uniform vec4 uSB[${MAXS}];

const float PI = 3.14159265359;
const float TAU = 6.28318530718;
const vec3 GOLD = vec3(1.0, 0.58, 0.14);
const vec3 HOT = vec3(1.0, 0.90, 0.66);

${runeTable}

float prog(float t0, float t1){ return clamp((uClock - t0) / (t1 - t0), 0.0, 1.0); }
float settle(float t1, float dur){ return clamp((uClock - t1) / dur, 0.0, 1.0); }

// A thin glowing stroke: crisp core, soft halo, white-hot while freshly drawn.
void shade(inout vec3 col, float d, float hw, float px, float heat, float inten, float haloAmt){
  float h = max(hw, px * 0.85);
  float cover = 1.0 - smoothstep(h - px * 0.75, h + px * 0.75, d);
  cover *= clamp(hw / h, 0.45, 1.0);
  float halo = exp(-d / (h * 4.0 + px)) * 0.09 * haloAmt;
  vec3 c = mix(GOLD, HOT, clamp(heat, 0.0, 1.0) * 0.7);
  col += c * (cover * (0.9 + heat * 1.3) + halo * (0.6 + heat * 1.0)) * inten;
}

// The spark that scribes the line.
void head(inout vec3 col, vec2 q, float pr, float inten){
  float on = smoothstep(0.0, 0.012, pr) * (1.0 - smoothstep(0.988, 1.0, pr));
  float d2 = dot(q, q);
  float g = 0.0003 / (d2 + 0.00012);
  float c = exp(-sqrt(d2) * 150.0) * 2.2;
  col += (vec3(1.0, 0.7, 0.35) * g * 0.45 + vec3(1.0, 0.93, 0.78) * c) * on * inten * 0.8;
}

float hsh(float a, float b, float c){
  return fract(sin(dot(vec3(a, b, c), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
}
float segP(vec2 p, vec2 a, vec2 b, float f){
  if (f <= 0.0) return 1e3;
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, f);
  return length(pa - ba * h);
}
float arcP(vec2 q, float R, float f){
  if (f <= 0.0) return 1e3;
  float a = fract((PI * 0.5 - atan(q.y, q.x)) / TAU);
  if (a > f && f < 1.0) return 1e3;
  return abs(length(q) - R);
}
float dotP(vec2 q, vec2 c, float rad, float f){
  if (f <= 0.0) return 1e3;
  return max(length(q - c) - rad * f, 0.0);
}

// Designed rune alphabet: strokes are scribed one after another; 'tip' is the pen.
float glyph0(vec2 g, float id, float seed, float gp, float u, out vec2 tip){
  vec2 q = g / u;
  int idx = int(floor(hsh(id, seed, 3.0) * float(NG)));
  idx = min(idx, NG - 1);
  int n = RN[idx];
  float d = 1e3;
  tip = vec2(1e3);
  for (int j = 0; j < ${MAXSEG}; j++){
    if (j >= n) break;
    float f = clamp(gp * float(n) - float(j), 0.0, 1.0);
    if (f <= 0.0) break;
    vec4 s = RS[idx * ${MAXSEG} + j];
    d = min(d, segP(q, s.xy, s.zw, f));
    tip = mix(s.xy, s.zw, f);
  }
  return d * u;
}

// Larger sigils: circle-cross, triangle, diamond, eye.
float glyph1(vec2 g, float id, float seed, float gp, float u){
  vec2 q = g / u;
  float h = hsh(id, seed, 1.0);
  float f0 = clamp(gp * 4.0, 0.0, 1.0);
  float f1 = clamp(gp * 4.0 - 1.0, 0.0, 1.0);
  float f2 = clamp(gp * 4.0 - 2.0, 0.0, 1.0);
  float f3 = clamp(gp * 4.0 - 3.0, 0.0, 1.0);
  float d = 1e3;
  if (h < 0.25){
    d = min(arcP(q, 1.7, f0), segP(q, vec2(0.0, -2.5), vec2(0.0, 2.5), f1));
    d = min(d, segP(q, vec2(-1.7, 0.0), vec2(1.7, 0.0), f2));
    d = min(d, dotP(q, vec2(0.0), 0.4, f3));
  } else if (h < 0.5){
    vec2 A = vec2(0.0, 2.4);
    vec2 B = vec2(-2.1, -1.6);
    vec2 C = vec2(2.1, -1.6);
    d = min(segP(q, A, B, f0), segP(q, B, C, f1));
    d = min(d, segP(q, C, A, f2));
    d = min(d, dotP(q, vec2(0.0, -0.3), 0.4, f3));
  } else if (h < 0.75){
    vec2 P0 = vec2(0.0, 2.5);
    vec2 P1 = vec2(1.6, 0.0);
    vec2 P2 = vec2(0.0, -2.5);
    vec2 P3 = vec2(-1.6, 0.0);
    d = min(segP(q, P0, P1, f0), segP(q, P1, P2, f1));
    d = min(d, segP(q, P2, P3, f2));
    d = min(d, segP(q, P3, P0, f3));
  } else {
    d = arcP(q, 2.1, clamp(gp * 2.0, 0.0, 1.0));
    d = min(d, arcP(q, 0.95, f2));
    d = min(d, dotP(q, vec2(0.0), 0.35, f3));
  }
  return d * u;
}

vec2 pv(float k, float R, vec4 B){
  float a = B.z + TAU * k * B.y / B.x;
  return R * vec2(cos(a), sin(a));
}

void main(){
  vec2 p = vP;
  float r = length(p);
  if (r > 1.09) discard;
  float px = length(vec2(dFdx(p.x), dFdy(p.x)));
  float ang = atan(p.y, p.x);
  float s = fract((PI * 0.5 - ang) / TAU); // 0 at the top, clockwise
  vec3 col = vec3(0.0);

  // ── rings ──
  for (int i = 0; i < ${MAXR}; i++){
    if (i >= uNR) break;
    vec4 A = uRA[i];
    vec4 B = uRB[i];
    float pr = prog(A.z, A.w);
    if (pr <= 0.0) continue;
    if (pr < 1.0){
      float ha = PI * 0.5 - pr * TAU;
      head(col, p - A.x * vec2(cos(ha), sin(ha)), pr, B.z);
    }
    float d = abs(r - A.x);
    if (d > 0.07) continue;
    float e = px * 1.5 / (TAU * A.x);
    float vis = pr >= 1.0 ? 1.0 : 1.0 - smoothstep(pr - e, pr, s);
    if (B.x > 0.0){
      float cs = fract(s * B.x);
      vis *= smoothstep(0.0, 0.06, cs) * (1.0 - smoothstep(B.y - 0.06, B.y, cs));
    }
    float st = settle(A.w, 1.0);
    float heat = exp(-max(pr - s, 0.0) * 12.0) * (1.0 - settle(A.w, 1.4));
    float flow = mix(1.0, 0.8 + 0.2 * sin(s * TAU * 4.0 - uTime * B.w + A.x * 10.0), st);
    // energy pulses circulate the finished ring: a bright head and a long tail
    float dir = mod(floor(A.x * 977.0), 2.0) * 2.0 - 1.0;
    float ph = fract(s * 1.0 - dir * uFlow * (0.045 + A.x * 0.03) + A.x * 7.0);
    float trav = pow(ph, 9.0) * st * (B.x > 0.0 ? 0.0 : 1.0) * (1.0 + uCharge * 0.8);
    shade(col, d, A.y, px, heat + trav * 0.9, B.z * vis * flow * (1.0 + trav * 1.7), 1.0);
  }

  // ── polygons / star polygons ──
  for (int i = 0; i < ${MAXP}; i++){
    if (i >= uNP) break;
    vec4 A = uPA[i];
    vec4 B = uPB[i];
    float pr = prog(A.z, A.w);
    if (pr <= 0.0) continue;
    float n = B.x;
    if (pr < 1.0){
      float kf = min(floor(pr * n), n - 1.0);
      float e = pr * n - kf;
      vec2 a = pv(kf, A.x, B);
      vec2 b = pv(kf + 1.0, A.x, B);
      head(col, p - mix(a, b, e), pr, B.w);
    }
    if (r > A.x + 0.06) continue;
    float st = settle(A.w, 1.4);
    float ft = settle(A.w, 1.0);
    for (int k = 0; k < ${MAXN}; k++){
      float kf = float(k);
      if (kf >= n) break;
      float e = clamp(pr * n - kf, 0.0, 1.0);
      if (e <= 0.0) break;
      vec2 a = pv(kf, A.x, B);
      vec2 b = pv(kf + 1.0, A.x, B);
      vec2 pa = p - a;
      vec2 ba = b - a;
      float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, e);
      float d = length(pa - ba * h);
      if (d > 0.06) continue;
      float sp = (kf + h) / n;
      float heat = exp(-max(pr - sp, 0.0) * 10.0) * (1.0 - st);
      float flow = mix(1.0, 0.78 + 0.22 * sin(sp * TAU * 3.0 - uTime * 1.2), ft);
      float pdir = mod(floor(A.x * 613.0 + B.x), 2.0) * 2.0 - 1.0;
      float pph = fract(sp * (n > 4.5 ? 1.0 : 2.0) - pdir * uFlow * 0.06 + A.z * 0.37);
      float ptrav = pow(pph, 12.0) * ft * (1.0 + uCharge);
      shade(col, d, A.y, px, heat + ptrav * 0.8, B.w * flow * (1.0 + ptrav * 1.6), 1.0);
    }
  }

  // ── rosettes: chains of circles, each traced in turn ──
  for (int i = 0; i < ${MAXS}; i++){
    if (i >= uNS) break;
    vec4 A = uSA[i];
    vec4 B = uSB[i];
    float pr = prog(A.z, A.w);
    if (pr <= 0.0) continue;
    float n = B.x;
    if (pr < 1.0){
      float kf = min(floor(pr * n), n - 1.0);
      float e = pr * n - kf;
      float a = B.y - TAU * kf / n;
      float ph = a - e * TAU;
      vec2 c = A.x * vec2(cos(a), sin(a));
      head(col, p - (c + A.y * vec2(cos(ph), sin(ph))), pr, B.w);
    }
    if (abs(r - A.x) > A.y + 0.06) continue;
    float st = settle(A.w, 1.4);
    for (int k = 0; k < ${MAXN}; k++){
      float kf = float(k);
      if (kf >= n) break;
      float e = clamp(pr * n - kf, 0.0, 1.0);
      if (e <= 0.0) break;
      float a = B.y - TAU * kf / n;
      vec2 q = p - A.x * vec2(cos(a), sin(a));
      float d = abs(length(q) - A.y);
      if (d > 0.06) continue;
      float t = fract((a - atan(q.y, q.x)) / TAU);
      float ee = px * 1.5 / (TAU * A.y);
      float vis = e >= 1.0 ? 1.0 : 1.0 - smoothstep(e - ee, e, t);
      float heat = exp(-max(e - t, 0.0) * 12.0) * (1.0 - st);
      float flow = mix(1.0, 0.8 + 0.2 * sin(kf * 1.7 + t * TAU - uTime * 1.1), st);
      float rph = fract((kf + t) / n * 3.0 - uFlow * 0.05);
      float rtrav = pow(rph, 10.0) * st * (1.0 + uCharge);
      shade(col, d, B.z, px, heat + rtrav * 0.7, B.w * vis * flow * (1.0 + rtrav * 1.4), 1.0);
    }
  }

  // ── ticks ──
  for (int i = 0; i < ${MAXT}; i++){
    if (i >= uNT) break;
    vec4 A = uTA[i];
    vec4 B = uTB[i];
    float pr = prog(A.z, A.w);
    if (pr <= 0.0) continue;
    if (pr < 1.0){
      float ha = PI * 0.5 - pr * TAU;
      head(col, p - 0.5 * (A.x + A.y) * vec2(cos(ha), sin(ha)), pr, B.w);
    }
    if (r < A.x - 0.03 || r > A.y + 0.03) continue;
    float vis = pr >= 1.0 ? 1.0 : 1.0 - smoothstep(pr - 0.004, pr, s);
    float sc = s * B.x;
    float cell = floor(sc + 0.5);
    float off = (sc - cell) * TAU * r / B.x;
    float isMajor = mod(cell, B.z) < 0.5 ? 1.0 : 0.0;
    float rr = max(A.x - isMajor * 0.008 - r, r - A.y);
    float d = length(vec2(max(abs(off) - B.y, 0.0), max(rr, 0.0)));
    float heat = exp(-max(pr - s, 0.0) * 14.0) * (1.0 - settle(A.w, 1.2));
    shade(col, d, 0.0004, px, heat, B.w * vis * (0.55 + 0.45 * isMajor), 0.6);
  }

  // ── rune bands ──
  for (int i = 0; i < ${MAXU}; i++){
    if (i >= uNU) break;
    vec4 A = uUA[i];
    vec4 B = uUB[i];
    float pr = prog(A.z, A.w);
    if (pr <= 0.0) continue;
    float rm = 0.5 * (A.x + A.y);
    if (pr < 1.0){
      float ha = PI * 0.5 - pr * TAU;
      head(col, p - rm * vec2(cos(ha), sin(ha)), pr, B.w * 0.8);
    }
    if (r < A.x - 0.012 || r > A.y + 0.012) continue;
    float cnt = B.x;
    float sc = s * cnt;
    float c = floor(sc);
    float gp = clamp(pr * cnt - c, 0.0, 1.0);
    if (gp <= 0.0) continue;
    vec2 g = vec2((fract(sc) - 0.5) * TAU * rm / cnt, r - rm);
    float u = (A.y - A.x) / 6.0;
    vec2 tip = vec2(1e3);
    float d = B.z < 0.5 ? glyph0(g, c, B.y, gp, u, tip) : glyph1(g, c, B.y, gp, u);
    float done = uClock - (A.z + (c + 1.0) / cnt * (A.w - A.z));
    float heat = gp < 1.0 ? 1.0 : exp(-max(done, 0.0) * 2.4);
    float flick = 0.84 + 0.16 * sin(uTime * 1.7 + c * 2.9 + B.y);
    shade(col, d, u * 0.1, px, heat, B.w * flick, 0.25);
    if (gp < 1.0 && B.z < 0.5){
      float dt = length(g - tip * u);
      col += vec3(1.0, 0.92, 0.72) * (exp(-dt * 260.0) * 1.2 + 0.00004 / (dt * dt + 0.00003)) * B.w * 0.6;
    }
  }

  // completion shock-wave sweeps over every drawn line
  if (uPulse >= 0.0){
    float w = (r - uPulse) / 0.09;
    col *= 1.0 + uPulseAmp * 2.2 * exp(-w * w);
  }
  col *= uGlobal * smoothstep(uInnerMask - 0.012, uInnerMask + 0.012, r);
  gl_FragColor = vec4(col, 1.0);
}
`;

const v4 = (a = 0, b = 0, c = 0, d = 0) => new THREE.Vector4(a, b, c, d);
const pad = (arr: THREE.Vector4[], n: number) => {
  while (arr.length < n) arr.push(v4());
  return arr;
};

export class MandalaLayer {
  readonly mesh: THREE.Mesh;
  readonly cfg: LayerCfg;
  private readonly material: THREE.ShaderMaterial;
  private base: number;
  private flow = 0;
  private readonly firstStart: number;

  constructor(cfg: LayerCfg) {
    this.cfg = cfg;
    this.base = cfg.phase;
    this.firstStart = Math.min(...cfg.els.map((e: MandalaEl) => e.t0));
    const rings = cfg.els.filter((e): e is RingEl => e.type === "ring");
    const polys = cfg.els.filter((e): e is PolyEl => e.type === "poly");
    const ticks = cfg.els.filter((e): e is TickEl => e.type === "ticks");
    const runes = cfg.els.filter((e): e is RuneEl => e.type === "runes");
    const rosettes = cfg.els.filter((e): e is RosetteEl => e.type === "rosette");

    this.material = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: {
        uClock: { value: 0 },
        uTime: { value: 0 },
        uGlobal: { value: 1 },
        uPulse: { value: -1 },
        uPulseAmp: { value: 0 },
        uFlow: { value: 0 },
        uCharge: { value: 0 },
        uInnerMask: { value: cfg.innerMask },
        uNR: { value: rings.length },
        uNP: { value: polys.length },
        uNT: { value: ticks.length },
        uNU: { value: runes.length },
        uNS: { value: rosettes.length },
        uRA: { value: pad(rings.map((e) => v4(e.r, e.w, e.t0, e.t1)), MAXR) },
        uRB: { value: pad(rings.map((e) => v4(e.dash ?? 0, e.dashFill ?? 0.5, e.i ?? 1.3, e.flow ?? 1.2)), MAXR) },
        uPA: { value: pad(polys.map((e) => v4(e.R, e.w, e.t0, e.t1)), MAXP) },
        uPB: { value: pad(polys.map((e) => v4(e.n, e.step, e.rot, e.i ?? 1.3)), MAXP) },
        uTA: { value: pad(ticks.map((e) => v4(e.r0, e.r1, e.t0, e.t1)), MAXT) },
        uTB: { value: pad(ticks.map((e) => v4(e.count, e.w, e.major, e.i ?? 1.2)), MAXT) },
        uUA: { value: pad(runes.map((e) => v4(e.r0, e.r1, e.t0, e.t1)), MAXU) },
        uUB: { value: pad(runes.map((e) => v4(e.count, e.seed, e.style, e.i ?? 1.3)), MAXU) },
        uSA: { value: pad(rosettes.map((e) => v4(e.Rc, e.rc, e.t0, e.t1)), MAXS) },
        uSB: { value: pad(rosettes.map((e) => v4(e.n, e.rot, e.w, e.i ?? 1.2)), MAXS) },
      },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });

    // tight annulus instead of a full quad: no fragments are spent on the empty centre
    const outer = layerOuterRadius(cfg);
    const inner = cfg.innerMask > 0 ? cfg.innerMask - 0.03 : 0.0001;
    const seg = 192;
    this.mesh = new THREE.Mesh(
      new THREE.RingGeometry(inner, outer / Math.cos(Math.PI / seg), seg, 1),
      this.material,
    );
    this.mesh.scale.setScalar(GATE_SCALE);
    this.mesh.position.z = cfg.z;
    this.mesh.renderOrder = 2 + Math.round(cfg.z * 10);
    this.mesh.frustumCulled = false;
    this.mesh.rotation.z = this.base;
  }

  update(time: number, dt: number, state: ExperienceState, camZ: number) {
    // time-based drift + a scroll-coupled component (reverses when scrolling back)
    const speedUp = 1 + 2.2 * state.gather * (1 - state.portalOpen);
    this.base += this.cfg.spin * dt * speedUp;
    this.mesh.rotation.z = this.base + this.cfg.scrollK * state.spinAngle;
    const u = this.material.uniforms;
    u.uClock.value = state.clock;
    u.uTime.value = time;
    // energy circulates faster as the crossing builds
    this.flow += dt * (1 + 4.5 * state.tension + 5 * Math.min(1, state.cross * 3) * (1 - Math.min(1, Math.max(0, (state.cross - 0.5) * 4))));
    u.uFlow.value = this.flow;
    u.uCharge.value = state.tension * 0.7 + Math.min(1, state.cross * 2.5);
    // a layer dissolves as the camera closes on it, so passing through never pops
    const near = Math.min(1, Math.max(0, (camZ - this.cfg.z) / 3.4));
    const fadeNear = near * near * (3 - 2 * near);
    u.uGlobal.value = 0.8 * state.energy * state.introGlow * (1 + 0.45 * state.gather) * fadeNear * (1.0 - 0.62 * Math.min(1, Math.max(0, (state.cross - 0.1) / 0.3)));
    u.uPulse.value = state.pulse;
    u.uPulseAmp.value = state.pulseAmp;
    this.mesh.visible = state.clock > this.firstStart - 0.2 && camZ > this.cfg.z + 0.005;
    this.mesh.updateMatrixWorld();
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
