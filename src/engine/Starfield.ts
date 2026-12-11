import * as THREE from "three";

export interface StarfieldOptions {
  count: number;
  near: number;
  far: number;
  spread: number;
  size: [number, number];
  warm?: number; // fraction of amber coloured points
  drift?: number;
  sizeScale?: number;
  /** Volume is a cone widening with depth: radius = base + slope * depth. Keeps density high through the portal window. */
  cone?: [number, number];
}

const vert = /* glsl */ `
attribute float aSize;
attribute float aSeed;
attribute vec3 aColor;
uniform float uTime;
uniform float uPixelRatio;
uniform float uVisible;
uniform float uDrift;
uniform float uSizeScale;
varying float vAlpha;
varying vec3 vColor;
void main(){
  vec3 p = position;
  p.x += sin(uTime * 0.11 + aSeed * 40.0) * uDrift;
  p.y += cos(uTime * 0.13 + aSeed * 70.0) * uDrift;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float dist = -mv.z;
  float tw = 0.62 + 0.38 * sin(uTime * (0.6 + aSeed * 2.2) + aSeed * 60.0);
  float nearFade = smoothstep(0.5, 5.0, dist);
  vAlpha = uVisible * tw * nearFade * (0.45 + aSize * 0.18) * smoothstep(330.0, 140.0, dist);
  vColor = aColor;
  gl_PointSize = clamp(aSize * uSizeScale * uPixelRatio * (34.0 / max(dist, 1.0)), 1.2 * uPixelRatio, 11.0 * uPixelRatio);
}
`;

const frag = /* glsl */ `
varying float vAlpha;
varying vec3 vColor;
void main(){
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  if (d > 1.0 || vAlpha < 0.004) discard;
  float core = pow(1.0 - d, 2.4);
  float cross = exp(-abs(c.x) * 26.0) * exp(-abs(c.y) * 90.0) + exp(-abs(c.y) * 26.0) * exp(-abs(c.x) * 90.0);
  gl_FragColor = vec4(vColor * (core + cross * 0.35) * vAlpha * 1.5, 1.0);
}
`;

/** Static volume of stars / dust. Lives in world space so the camera flies through it. */
export class Starfield {
  readonly points: THREE.Points;
  readonly material: THREE.ShaderMaterial;

  constructor(o: StarfieldOptions) {
    const pos = new Float32Array(o.count * 3);
    const size = new Float32Array(o.count);
    const seed = new Float32Array(o.count);
    const col = new Float32Array(o.count * 3);
    const ivory = new THREE.Color(1.0, 0.95, 0.85);
    const blue = new THREE.Color(0.72, 0.84, 1.0);
    const amber = new THREE.Color(1.0, 0.62, 0.25);
    const tmp = new THREE.Color();
    for (let i = 0; i < o.count; i++) {
      const a = Math.random() * Math.PI * 2;
      const zt = Math.pow(Math.random(), 1.35);
      const depth = o.near + (o.far - o.near) * zt;
      const rMax = o.cone ? o.cone[0] + o.cone[1] * depth : o.spread;
      const r = Math.sqrt(Math.random()) * rMax;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = Math.sin(a) * r;
      pos[i * 3 + 2] = -depth;
      size[i] = o.size[0] + Math.pow(Math.random(), 2.2) * (o.size[1] - o.size[0]);
      seed[i] = Math.random();
      const roll = Math.random();
      if (roll < (o.warm ?? 0.08)) tmp.copy(amber);
      else tmp.copy(ivory).lerp(blue, Math.random() * 0.8);
      col[i * 3] = tmp.r;
      col[i * 3 + 1] = tmp.g;
      col[i * 3 + 2] = tmp.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
    this.material = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uVisible: { value: 0 },
        uDrift: { value: o.drift ?? 0.0 },
        uSizeScale: { value: o.sizeScale ?? 1 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  update(time: number, pixelRatio: number, visible: number) {
    const u = this.material.uniforms;
    u.uTime.value = time;
    u.uPixelRatio.value = pixelRatio;
    u.uVisible.value = visible;
    this.points.visible = visible > 0.001;
  }

  dispose() {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}
