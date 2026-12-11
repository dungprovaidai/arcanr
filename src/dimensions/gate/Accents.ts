import * as THREE from "three";
import { GATE_SCALE } from "./config";

/* ───────────── Centre spark: the very first light ───────────── */

const sparkVert = /* glsl */ `
varying vec2 vP;
void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const sparkFrag = /* glsl */ `
varying vec2 vP;
uniform float uI;
uniform float uTime;
void main(){
  vec2 q = vP;
  float d = length(q);
  float core = exp(-d * d * 1400.0) * 3.0;
  float glow = 0.006 / (d * d + 0.0035);
  float cross = exp(-abs(q.x) * 22.0) * exp(-abs(q.y) * 300.0) + exp(-abs(q.y) * 22.0) * exp(-abs(q.x) * 300.0);
  float fl = 0.82 + 0.18 * sin(uTime * 41.0) * sin(uTime * 23.0 + 1.0);
  vec3 col = (vec3(1.0, 0.92, 0.74) * core + vec3(1.0, 0.55, 0.15) * (glow * 0.45 + cross * 0.75)) * uI * fl;
  col *= 1.0 - smoothstep(0.7, 1.0, d);
  gl_FragColor = vec4(col, 1.0);
}
`;

export class CenterSpark {
  readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;
  constructor() {
    this.material = new THREE.ShaderMaterial({
      vertexShader: sparkVert,
      fragmentShader: sparkFrag,
      uniforms: { uI: { value: 0 }, uTime: { value: 0 } },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.mesh.renderOrder = 30;
    this.mesh.frustumCulled = false;
  }
  update(time: number, intensity: number, size: number) {
    this.material.uniforms.uI.value = intensity;
    this.material.uniforms.uTime.value = time;
    this.mesh.scale.setScalar(size);
    this.mesh.visible = intensity > 0.002;
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}

/* ───────────── Halo: warm ambience + anamorphic streaks ───────────── */

const haloFrag = /* glsl */ `
varying vec2 vP;
uniform float uI;
uniform float uTime;
void main(){
  vec2 u = vP * 2.6;      // ring radius ≈ 1
  float r = length(u);
  float glow = exp(-r * 2.2) * 0.035 + exp(-pow((r - 0.97) / 0.2, 2.0)) * 0.03;
  float streak = exp(-abs(u.y) * 30.0) * exp(-abs(u.x) * 1.1) * 0.10
               + exp(-abs(u.y) * 90.0) * exp(-abs(u.x) * 0.7) * 0.08
               + exp(-abs(u.x) * 40.0) * exp(-abs(u.y) * 1.6) * 0.04;
  float breathe = 0.92 + 0.08 * sin(uTime * 0.9);
  vec3 col = vec3(1.0, 0.5, 0.12) * (glow + streak) * uI * breathe;
  col *= 1.0 - smoothstep(0.85, 1.0, max(abs(vP.x), abs(vP.y)));
  gl_FragColor = vec4(col, 1.0);
}
`;

export class Halo {
  readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;
  constructor() {
    this.material = new THREE.ShaderMaterial({
      vertexShader: sparkVert,
      fragmentShader: haloFrag,
      uniforms: { uI: { value: 0 }, uTime: { value: 0 } },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.mesh.scale.setScalar(GATE_SCALE * 2.6);
    this.mesh.position.z = -0.05;
    this.mesh.renderOrder = 0;
    this.mesh.frustumCulled = false;
  }
  update(time: number, intensity: number) {
    this.material.uniforms.uI.value = intensity;
    this.material.uniforms.uTime.value = time;
    this.mesh.visible = intensity > 0.002;
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}

/* ───────────── Embers: orbiting golden dust ───────────── */

const emberVert = /* glsl */ `
attribute vec4 aSeed; // rho, theta, z, rand
uniform float uPhase;
uniform float uTime;
uniform float uReveal;
uniform float uFade;
uniform float uPixelRatio;
uniform float uScale;
varying float vAlpha;
void main(){
  float dirn = aSeed.w > 0.5 ? 1.0 : -1.0;
  float th = aSeed.y + uPhase * (0.05 + 0.12 / (aSeed.x + 0.3)) * dirn;
  vec3 pos = vec3(aSeed.x * cos(th), aSeed.x * sin(th), 0.0) * uScale;
  pos.z = aSeed.z + sin(uTime * 0.4 + aSeed.w * 30.0) * 0.12;
  pos.xy += vec2(sin(uTime * 0.3 + aSeed.w * 50.0), cos(uTime * 0.27 + aSeed.w * 70.0)) * 0.07;
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  float tw = 0.5 + 0.5 * sin(uTime * (1.0 + aSeed.w * 3.0) + aSeed.w * 100.0);
  float rv = smoothstep(uReveal * 1.7, uReveal * 1.7 - 0.25, aSeed.x);
  vAlpha = rv * tw * tw * (0.25 + aSeed.w * 0.75) * uFade;
  gl_PointSize = clamp((1.2 + aSeed.w * 2.4) * uPixelRatio * (11.0 / max(-mv.z, 0.5)), 1.0, 12.0 * uPixelRatio);
}
`;
const emberFrag = /* glsl */ `
varying float vAlpha;
void main(){
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0 || vAlpha < 0.004) discard;
  float a = pow(1.0 - d, 2.0);
  gl_FragColor = vec4(vec3(1.0, 0.62, 0.2) * a * vAlpha * 2.2, 1.0);
}
`;

export class Embers {
  readonly points: THREE.Points;
  private readonly material: THREE.ShaderMaterial;
  private phase = 0;
  constructor(count = 900) {
    const seed = new Float32Array(count * 4);
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      seed[i * 4] = 0.38 + Math.pow(Math.random(), 0.8) * 1.15; // rho
      seed[i * 4 + 1] = Math.random() * Math.PI * 2;
      seed[i * 4 + 2] = 0.05 + Math.random() * 2.5;
      seed[i * 4 + 3] = Math.random();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 4));
    this.material = new THREE.ShaderMaterial({
      vertexShader: emberVert,
      fragmentShader: emberFrag,
      uniforms: {
        uPhase: { value: 0 },
        uTime: { value: 0 },
        uReveal: { value: 0 },
        uFade: { value: 1 },
        uPixelRatio: { value: 1 },
        uScale: { value: GATE_SCALE },
      },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 15;
  }
  update(time: number, dt: number, spin: number, reveal: number, pixelRatio: number, fade = 1) {
    this.phase += dt * spin;
    const u = this.material.uniforms;
    u.uPhase.value = this.phase;
    u.uTime.value = time;
    u.uReveal.value = reveal;
    u.uFade.value = fade;
    u.uPixelRatio.value = pixelRatio;
    this.points.visible = reveal > 0.001 && fade > 0.003;
  }
  dispose() {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}
