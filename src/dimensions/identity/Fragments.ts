import * as THREE from "three";
import { setWindowed, stencilWindow } from "../../engine/bake";

const vert = /* glsl */ `
attribute vec4 aPos;   // xyz = anchor, w = scale
attribute vec4 aRot;   // tilt x, tilt y, spin speed, phase
attribute vec4 aMisc;  // type, seed, warm(0/1), drift
uniform float uTime;
uniform float uVisible;
varying vec2 vP;
varying float vAlpha;
varying vec4 vMisc;
void main(){
  vP = position.xy;
  vMisc = aMisc;
  float seed = aMisc.y;
  float a = aRot.w + uTime * aRot.z;
  vec3 l = vec3(position.xy * aPos.w, 0.0);
  float c = cos(a), s = sin(a);
  l.xy = mat2(c, -s, s, c) * l.xy;
  float tx = aRot.x + sin(uTime * 0.06 + seed * 20.0) * 0.18;
  float ty = aRot.y + cos(uTime * 0.05 + seed * 33.0) * 0.18;
  l = vec3(l.x, l.y * cos(tx) - l.z * sin(tx), l.y * sin(tx) + l.z * cos(tx));
  l = vec3(l.x * cos(ty) + l.z * sin(ty), l.y, -l.x * sin(ty) + l.z * cos(ty));
  vec3 wp = aPos.xyz + l;
  wp += vec3(sin(uTime * 0.05 * aMisc.w + seed * 30.0) * 0.7, cos(uTime * 0.043 * aMisc.w + seed * 51.0) * 0.5, sin(uTime * 0.03 + seed * 12.0) * 0.6);
  vec4 mv = modelViewMatrix * vec4(wp, 1.0);
  gl_Position = projectionMatrix * mv;
  float d = -mv.z;
  vAlpha = uVisible * smoothstep(1.2, 5.5, d) * (1.0 - smoothstep(38.0, 85.0, d))
         * (0.62 + 0.38 * sin(uTime * 0.25 + seed * 40.0));
}
`;

const frag = /* glsl */ `
precision highp float;
varying vec2 vP;
varying float vAlpha;
varying vec4 vMisc;
const float TAU = 6.28318530718;
float hsh(float n){ return fract(sin(n * 127.1) * 43758.5453); }

float ln(float d, float w, float aa){ return 1.0 - smoothstep(w - aa, w + aa, d); }
float seg(vec2 p, vec2 a, vec2 b){
  vec2 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}

void main(){
  if (vAlpha < 0.004) discard;
  float t = vMisc.x;
  float seed = vMisc.y;
  vec2 p = vP;
  float r = length(p);
  if (r > 1.0) discard;
  float ang = atan(p.y, p.x);
  float aa = fwidth(r) * 1.1 + 1e-4;
  float v = 0.0;
  float glow = 0.0;

  if (t < 0.5) {
    // a shattered double ring with a tick scale
    float k = fract(ang / TAU * 3.0 + seed);
    float arc = smoothstep(0.0, 0.02, k) * (1.0 - smoothstep(0.58, 0.6, k));
    float d1 = abs(r - 0.9);
    v += ln(d1, 0.012, aa) * arc;
    glow += exp(-d1 * 40.0) * arc * 0.25;
    float k2 = fract(ang / TAU * 5.0 - seed * 2.0);
    float arc2 = smoothstep(0.0, 0.02, k2) * (1.0 - smoothstep(0.3, 0.32, k2));
    v += ln(abs(r - 0.78), 0.006, aa) * arc2 * 0.8;
    float tick = abs(fract(ang / TAU * 72.0) - 0.5);
    float tm = smoothstep(0.46, 0.5, 1.0 - tick) * step(0.62, r) * step(r, 0.7) * arc;
    v += tm * 0.55;
  } else if (t < 1.5) {
    // a cut polygon: edges of a triangle / square / pentagon with severed corners
    float n = 3.0 + floor(hsh(seed) * 3.0);
    float sector = TAU / n;
    float q = mod(ang + seed * 6.0 + sector * 0.5, sector) - sector * 0.5;
    float dp = abs(r * cos(q) - 0.74 * cos(sector * 0.5));
    float k = fract(ang / TAU * 2.0 + seed);
    float arc = 1.0 - smoothstep(0.7, 0.72, k);
    v += ln(dp, 0.011, aa) * arc * step(r, 0.98);
    glow += exp(-dp * 38.0) * arc * 0.2;
    v += ln(abs(r - 0.35), 0.005, aa) * 0.6 * (1.0 - smoothstep(0.5, 0.52, fract(ang / TAU * 4.0 + seed * 3.0)));
  } else if (t < 2.5) {
    // runic shards: loose strokes of an unknown script
    float d = 1e3;
    for (int i = 0; i < 6; i++){
      float fi = float(i) + seed * 9.0;
      vec2 a = (vec2(hsh(fi), hsh(fi + 3.1)) - 0.5) * 1.5;
      vec2 b = a + (vec2(hsh(fi + 7.7), hsh(fi + 5.3)) - 0.5) * 0.9;
      d = min(d, seg(p, a, b));
    }
    v += ln(d, 0.014, aa) * 0.95;
    glow += exp(-d * 34.0) * 0.28;
    v += ln(abs(r - 0.95), 0.004, aa) * (1.0 - smoothstep(0.3, 0.32, fract(ang / TAU * 2.0 + seed))) * 0.5;
  } else {
    // an orbit with a single bright mote
    float d1 = abs(r - 0.82);
    v += ln(d1, 0.007, aa) * 0.8;
    float a2 = seed * TAU;
    vec2 mote = 0.82 * vec2(cos(a2), sin(a2));
    float dm = length(p - mote);
    v += exp(-dm * dm * 900.0) * 1.8;
    glow += exp(-dm * 14.0) * 0.18 + exp(-d1 * 30.0) * 0.12;
    v += (ln(abs(p.x), 0.004, aa) * step(abs(p.y), 0.14) + ln(abs(p.y), 0.004, aa) * step(abs(p.x), 0.14)) * 0.55;
  }

  float edge = 1.0 - smoothstep(0.9, 1.0, r);
  float lum = (v + glow) * edge * vAlpha;
  vec3 warm = vec3(1.0, 0.62, 0.24);
  vec3 cool = vec3(0.60, 0.78, 1.0);
  vec3 col = mix(cool, warm, vMisc.z) * lum;
  col += vec3(1.0, 0.92, 0.8) * v * v * edge * vAlpha * 0.2;
  gl_FragColor = vec4(col * 0.5, 1.0);
}
`;

interface Opts {
  count: number;
  /** Rejection test so fragments never cross the typography. */
  avoid: (x: number, y: number, z: number) => boolean;
  /** Seed of the deterministic composition. */
  seed?: number;
  /** How deep the field reaches in front of the mesh origin. */
  depth?: number;
  /** Fraction of warm (amber) shards. */
  warm?: number;
}

/**
 * Slowly drifting arcane fragments: shards of a shattered sigil adrift in the new dimension.
 * One instanced draw call, all drawing done procedurally in the fragment shader.
 */
export class Fragments {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;

  constructor(o: Opts) {
    const geo = new THREE.InstancedBufferGeometry();
    const base = new THREE.PlaneGeometry(2, 2);
    geo.index = base.index;
    geo.setAttribute("position", base.getAttribute("position"));
    geo.setAttribute("uv", base.getAttribute("uv"));
    const pos = new Float32Array(o.count * 4);
    const rot = new Float32Array(o.count * 4);
    const misc = new Float32Array(o.count * 4);
    let rng = o.seed ?? 1337;
    const rand = () => ((rng = (rng * 1664525 + 1013904223) >>> 0) / 4294967296); // deterministic composition
    for (let i = 0; i < o.count; i++) {
      let x = 0, y = 0, z = 0;
      for (let tries = 0; tries < 40; tries++) {
        z = -3 - Math.pow(rand(), 0.8) * (o.depth ?? 62);
        const spread = 4 + Math.abs(z) * 0.5;
        x = (rand() * 2 - 1) * spread * 1.5;
        y = (rand() * 2 - 1) * spread * 0.7;
        if (!o.avoid(x, y, z)) break;
      }
      const sc = 0.7 + Math.pow(rand(), 1.8) * 3.2 * (0.6 + Math.abs(z) * 0.03);
      pos.set([x, y, z, sc], i * 4);
      rot.set([(rand() - 0.5) * 1.5, (rand() - 0.5) * 1.5, (rand() - 0.5) * 0.09, rand() * 6.28], i * 4);
      misc.set([Math.floor(rand() * 4), rand(), rand() < (o.warm ?? 0.62) ? 1 : 0, 0.5 + rand()], i * 4);
    }
    geo.setAttribute("aPos", new THREE.InstancedBufferAttribute(pos, 4));
    geo.setAttribute("aRot", new THREE.InstancedBufferAttribute(rot, 4));
    geo.setAttribute("aMisc", new THREE.InstancedBufferAttribute(misc, 4));
    geo.instanceCount = o.count;
    base.dispose();

    this.material = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: { uTime: { value: 0 }, uVisible: { value: 1 } },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    stencilWindow(this.material);
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -6;
  }

  update(time: number, visible: number, windowed: boolean) {
    this.material.uniforms.uTime.value = time;
    this.material.uniforms.uVisible.value = visible;
    setWindowed(this.material, windowed);
    this.mesh.visible = visible > 0.002;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
