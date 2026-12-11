import * as THREE from "three";

const MAX = 1400; // particles
const TRAIL = 8; // vertices per particle → comet trail

const vert = /* glsl */ `
attribute vec3 aVel;
attribute vec4 aData; // birth, life, size, seed
attribute float aTrail;
uniform float uTime;
uniform float uPixelRatio;
varying float vAlpha;
varying float vHeat;

void main(){
  float age = uTime - aData.x - aTrail * 0.024;
  float life = aData.y;
  float k = age / life;
  if (age < 0.0 || k > 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vAlpha = 0.0;
    vHeat = 0.0;
    return;
  }
  float drag = 1.7;
  vec3 pos = position + aVel * ((1.0 - exp(-drag * age)) / drag);
  float sd = aData.w * 40.0;
  pos.y += 0.07 * age * age + sin(age * 6.0 + sd) * 0.012;
  pos.x += cos(age * 5.0 + sd * 1.3) * 0.012;
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  float tf = 1.0 - aTrail / ${TRAIL}.0;
  float fade = pow(1.0 - k, 1.4) * smoothstep(0.0, 0.04, k + 0.02);
  float flick = 0.7 + 0.3 * sin(age * 38.0 + sd);
  vAlpha = fade * tf * flick;
  vHeat = (1.0 - k) * tf;
  gl_PointSize = clamp(aData.z * uPixelRatio * (10.0 / max(-mv.z, 0.5)) * (0.45 + 0.55 * tf), 0.0, 26.0 * uPixelRatio);
}
`;

const frag = /* glsl */ `
varying float vAlpha;
varying float vHeat;
void main(){
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0 || vAlpha < 0.003) discard;
  float a = pow(1.0 - d, 2.2);
  vec3 col = mix(vec3(1.0, 0.42, 0.08), vec3(1.0, 0.88, 0.58), vHeat * vHeat);
  gl_FragColor = vec4(col * a * vAlpha * 2.6, 1.0);
}
`;

/**
 * GPU-simulated spark / ember system. The CPU only writes birth data into a
 * ring buffer; position, drag, flicker and the comet trail are evaluated in the
 * vertex shader from the particle age.
 */
export class SparkSystem {
  readonly points: THREE.Points;
  private readonly material: THREE.ShaderMaterial;
  private head = 0;
  private dirtyFrom = Infinity;
  private dirtyTo = -1;
  private wrapped = false;
  private time = 0;
  private readonly origin: Float32Array;
  private readonly vel: Float32Array;
  private readonly data: Float32Array;
  private readonly trail: Float32Array;
  private readonly geo = new THREE.BufferGeometry();

  constructor() {
    const n = MAX * TRAIL;
    this.origin = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.data = new Float32Array(n * 4);
    this.trail = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      this.data[i * 4] = -1000;
      this.data[i * 4 + 1] = 1;
      this.trail[i] = i % TRAIL;
    }
    const mk = (arr: Float32Array, size: number) => {
      const a = new THREE.BufferAttribute(arr, size);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    this.geo.setAttribute("position", mk(this.origin, 3));
    this.geo.setAttribute("aVel", mk(this.vel, 3));
    this.geo.setAttribute("aData", mk(this.data, 4));
    this.geo.setAttribute("aTrail", new THREE.BufferAttribute(this.trail, 1));
    this.material = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: { uTime: { value: 0 }, uPixelRatio: { value: 1 } },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(this.geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 20;
  }

  update(time: number, pixelRatio: number) {
    this.time = time;
    this.material.uniforms.uTime.value = time;
    this.material.uniforms.uPixelRatio.value = pixelRatio;
    this.flush();
  }

  emit(
    x: number, y: number, z: number,
    vx: number, vy: number, vz: number,
    life: number, size: number,
  ) {
    const seed = Math.random();
    const base = this.head * TRAIL;
    for (let j = 0; j < TRAIL; j++) {
      const i = base + j;
      this.origin[i * 3] = x;
      this.origin[i * 3 + 1] = y;
      this.origin[i * 3 + 2] = z;
      this.vel[i * 3] = vx;
      this.vel[i * 3 + 1] = vy;
      this.vel[i * 3 + 2] = vz;
      this.data[i * 4] = this.time;
      this.data[i * 4 + 1] = life;
      this.data[i * 4 + 2] = size;
      this.data[i * 4 + 3] = seed;
    }
    const slot = this.head;
    this.dirtyFrom = Math.min(this.dirtyFrom, slot);
    this.dirtyTo = Math.max(this.dirtyTo, slot);
    this.head = (this.head + 1) % MAX;
    if (this.head === 0) this.wrapped = true;
  }

  /** Uploads only the particle slots written this frame (not the whole ring buffer). */
  private flush() {
    if (this.dirtyTo < 0) return;
    const full = this.wrapped && this.dirtyFrom <= this.dirtyTo && this.dirtyTo - this.dirtyFrom > MAX * 0.5;
    const from = full ? 0 : this.dirtyFrom;
    const to = full ? MAX - 1 : this.dirtyTo;
    const cnt = (to - from + 1) * TRAIL;
    const start = from * TRAIL;
    const attrs: [THREE.BufferAttribute, number][] = [
      [this.geo.attributes.position as THREE.BufferAttribute, 3],
      [this.geo.attributes.aVel as THREE.BufferAttribute, 3],
      [this.geo.attributes.aData as THREE.BufferAttribute, 4],
    ];
    for (const [a, size] of attrs) {
      a.clearUpdateRanges();
      a.addUpdateRange(start * size, cnt * size);
      a.needsUpdate = true;
    }
    this.dirtyFrom = Infinity;
    this.dirtyTo = -1;
    this.wrapped = false;
  }

  dispose() {
    this.geo.dispose();
    this.material.dispose();
  }
}
