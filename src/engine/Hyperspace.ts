import * as THREE from "three";

const COUNT = 1100;
const TILE = 140; // length of the streak volume in front of the camera

const vert = /* glsl */ `
attribute float aEnd;
attribute float aSeed;
uniform float uLen;
uniform float uInt;
varying float vA;
varying float vH;
void main(){
  // streaks live in world space and tile around the camera, so the speed is real parallax
  float base = position.z;
  float zc = cameraPosition.z;
  float wz = base + ${TILE.toFixed(1)} * floor((zc - base) / ${TILE.toFixed(1)});
  float d = zc - wz;
  float len = uLen * (0.35 + aSeed * 0.9);
  vec3 p = vec3(position.xy + cameraPosition.xy, wz + aEnd * len);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float fadeIn = smoothstep(2.0, 14.0, d);
  float fadeOut = 1.0 - smoothstep(${(TILE * 0.55).toFixed(1)}, ${TILE.toFixed(1)}, d);
  vA = uInt * fadeIn * fadeOut * (1.0 - aEnd * 0.92) * (0.35 + aSeed * 0.9);
  vH = aSeed;
}
`;

const frag = /* glsl */ `
precision highp float;
uniform vec3 uColor;
varying float vA;
varying float vH;
void main(){
  if (vA < 0.003) discard;
  vec3 c = mix(uColor, vec3(1.0, 0.95, 0.85), vH * 0.35);
  gl_FragColor = vec4(c * vA, 1.0);
}
`;

/**
 * Light-thread streaks that stretch along the direction of travel. Used by the long transitions between
 * dimensions: it is the visible proof that the camera is being drawn through space at speed.
 */
export class Hyperspace {
  readonly lines: THREE.LineSegments;
  private readonly material: THREE.ShaderMaterial;
  private readonly color = new THREE.Color();

  constructor() {
    const pos = new Float32Array(COUNT * 2 * 3);
    const end = new Float32Array(COUNT * 2);
    const seed = new Float32Array(COUNT * 2);
    let rng = 90210;
    const rand = () => ((rng = (rng * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < COUNT; i++) {
      const a = rand() * Math.PI * 2;
      const r = 1.6 + Math.pow(rand(), 1.6) * 16;
      const z = -rand() * TILE;
      const s = rand();
      for (let k = 0; k < 2; k++) {
        const j = i * 2 + k;
        pos[j * 3] = Math.cos(a) * r;
        pos[j * 3 + 1] = Math.sin(a) * r * 0.62;
        pos[j * 3 + 2] = z;
        end[j] = k;
        seed[j] = s;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aEnd", new THREE.BufferAttribute(end, 1));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    this.material = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: { uLen: { value: 0 }, uInt: { value: 0 }, uColor: { value: new THREE.Color(1, 0.7, 0.3) } },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    this.lines = new THREE.LineSegments(geo, this.material);
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 18;
    this.lines.visible = false;
  }

  /** `speed` in world units / s, `intensity` 0..1. */
  update(speed: number, intensity: number, col: [number, number, number]) {
    const u = this.material.uniforms;
    u.uLen.value = Math.min(46, speed * 0.1);
    u.uInt.value = intensity * 2.4;
    this.color.setRGB(col[0], col[1], col[2]);
    (u.uColor.value as THREE.Color).copy(this.color);
    this.lines.visible = intensity > 0.003;
  }

  dispose() {
    this.lines.geometry.dispose();
    this.material.dispose();
  }
}
