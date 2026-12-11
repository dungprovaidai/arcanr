import * as THREE from "three";
import { GATE_SCALE } from "./config";

const vert = /* glsl */ `
varying float vA;
void main(){
  vA = atan(position.y, position.x);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const frag = /* glsl */ `
precision highp float;
varying float vA;
uniform float uHead;
uniform float uI;
const float TAU = 6.28318530718;
void main(){
  float p1 = fract((uHead - vA) / TAU);
  float p2 = fract((uHead + 3.14159265 - vA) / TAU);
  float b = max(exp(-p1 * 7.0), exp(-p2 * 9.0) * 0.7);
  float amb = 0.1;
  vec3 col = vec3(1.0, 0.56, 0.16) * (amb + b * 1.6) + vec3(1.0, 0.9, 0.7) * pow(b, 4.0) * 1.2;
  gl_FragColor = vec4(col * uI, 1.0);
}
`;

const sparkVert = /* glsl */ `
uniform float uPx;
uniform float uI;
varying float vI;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  vI = uI;
  gl_PointSize = clamp(34.0 * uPx / max(-mv.z, 1.0), 2.0, 60.0);
}
`;
const sparkFrag = /* glsl */ `
precision highp float;
varying float vI;
void main(){
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  float a = pow(1.0 - d, 2.6);
  gl_FragColor = vec4(vec3(1.0, 0.8, 0.5) * a * vI * 1.6, 1.0);
}
`;

interface Ring {
  group: THREE.Group;
  mat: THREE.ShaderMaterial;
  radius: number;
  speed: number;
  precess: THREE.Vector3;
  head: number;
}

/**
 * Three slowly tumbling orbital rings in true 3D. A bright comet runs around
 * each one with a long fading trail, and a spark rides the head.
 */
export class Gimbals {
  readonly group = new THREE.Group();
  private readonly rings: Ring[] = [];
  private readonly sparkMat: THREE.ShaderMaterial;
  private readonly sparkGeo = new THREE.BufferGeometry();
  private readonly sparkPos = new Float32Array(6 * 3);
  private readonly sparkObj: THREE.Points;
  private readonly tmp = new THREE.Vector3();

  constructor() {
    const specs = [
      { r: 1.13, tilt: [1.15, 0.0, 0.3], speed: 0.55, prec: [0.0, 0.0, 0.05] },
      { r: 1.07, tilt: [0.25, 1.2, 0.0], speed: -0.42, prec: [0.0, 0.0, -0.04] },
      { r: 0.86, tilt: [1.35, -0.5, 0.9], speed: 0.8, prec: [0.0, 0.0, 0.08] },
    ];
    for (const s of specs) {
      const g = new THREE.Group();
      g.rotation.set(s.tilt[0], s.tilt[1], s.tilt[2]);
      const mat = new THREE.ShaderMaterial({
        vertexShader: vert,
        fragmentShader: frag,
        uniforms: { uHead: { value: 0 }, uI: { value: 0 } },
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(new THREE.TorusGeometry(s.r * GATE_SCALE, 0.011, 5, 256), mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 8;
      g.add(mesh);
      this.group.add(g);
      this.rings.push({
        group: g, mat, radius: s.r * GATE_SCALE, speed: s.speed,
        precess: new THREE.Vector3(...s.prec), head: Math.random() * 6,
      });
    }
    this.sparkGeo.setAttribute("position", new THREE.BufferAttribute(this.sparkPos, 3));
    this.sparkMat = new THREE.ShaderMaterial({
      vertexShader: sparkVert,
      fragmentShader: sparkFrag,
      uniforms: { uPx: { value: 1 }, uI: { value: 0 } },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    this.sparkObj = new THREE.Points(this.sparkGeo, this.sparkMat);
    this.sparkObj.frustumCulled = false;
    this.sparkObj.renderOrder = 9;
    this.group.add(this.sparkObj);
  }

  update(dt: number, intensity: number, pixelRatio: number, sparksOut?: (x: number, y: number, z: number) => void) {
    this.group.visible = intensity > 0.002;
    if (!this.group.visible) return;
    this.rings.forEach((r, i) => {
      r.head += r.speed * dt * 2.4;
      r.group.rotation.x += r.precess.x * dt;
      r.group.rotation.z += r.precess.z * dt;
      r.mat.uniforms.uHead.value = r.head;
      r.mat.uniforms.uI.value = intensity;
      for (let k = 0; k < 2; k++) {
        const a = r.head + k * Math.PI;
        this.tmp.set(Math.cos(a) * r.radius, Math.sin(a) * r.radius, 0);
        r.group.updateMatrix();
        this.tmp.applyMatrix4(r.group.matrix);
        this.sparkPos[(i * 2 + k) * 3] = this.tmp.x;
        this.sparkPos[(i * 2 + k) * 3 + 1] = this.tmp.y;
        this.sparkPos[(i * 2 + k) * 3 + 2] = this.tmp.z;
        if (k === 0 && sparksOut && Math.random() < dt * 14) {
          this.group.localToWorld(this.tmp);
          sparksOut(this.tmp.x, this.tmp.y, this.tmp.z);
        }
      }
    });
    this.sparkGeo.attributes.position.needsUpdate = true;
    this.sparkMat.uniforms.uPx.value = pixelRatio;
    this.sparkMat.uniforms.uI.value = intensity;
  }

  dispose() {
    this.rings.forEach((r) => {
      (r.group.children[0] as THREE.Mesh).geometry.dispose();
      r.mat.dispose();
    });
    this.sparkGeo.dispose();
    this.sparkMat.dispose();
  }
}
