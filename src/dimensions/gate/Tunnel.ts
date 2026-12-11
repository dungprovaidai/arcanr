import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { setWindowed, stencilWindow } from "../../engine/bake";
import { GATE_SCALE, PORTAL_RADIUS } from "./config";

const N = 14;
const GAP = 0.9; // spacing between gates, world units
const R = GATE_SCALE * PORTAL_RADIUS * 0.985;
const HW = 0.085; // half width of a gate band, world units

const vert = /* glsl */ `
attribute float aIdx;
varying vec2 vP;
varying float vIdx;
varying float vView;
void main(){
  vP = position.xy;
  vIdx = aIdx;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vView = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

const frag = /* glsl */ `
precision highp float;
varying vec2 vP;
varying float vIdx;
varying float vView;
uniform float uTime;
uniform float uOpen;
uniform float uArrive;
uniform float uBoost;
const float TAU = 6.28318530718;
void main(){
  float rad = (length(vP) - ${R.toFixed(4)}) / ${HW.toFixed(3)};
  float ang = atan(vP.y, vP.x);
  float dir = mod(vIdx, 2.0) * 2.0 - 1.0;
  float a = ang + uTime * 0.09 * dir * (1.0 + vIdx * 0.18) + vIdx * 1.3;
  float seg = 0.5 + 0.5 * smoothstep(0.3, 0.45, abs(sin(a * 24.0)));
  float pulse = pow(0.5 + 0.5 * cos(a - uTime * 0.9 * dir + vIdx * 2.0), 7.0);
  float line = exp(-rad * rad * 26.0);
  float haze = exp(-abs(rad) * 2.6) * 0.012;
  float depth = 1.0 - vIdx / ${N}.0 * 0.62;
  vec3 col = vec3(1.0, 0.56, 0.16) * (line * seg * (0.26 + 1.1 * pulse) + haze) * depth;
  col += vec3(1.0, 0.86, 0.6) * line * pulse * pulse * 0.5 * depth;
  // a gate dissolves as the lens reaches it (never a hard flash), and the whole tube
  // lets go gently as the traveller settles in the new dimension
  float near = smoothstep(0.1, 1.9, vView);
  float far = 1.0 - smoothstep(7.0, 12.5, vView) * 0.8;
  float calm = 1.0 - uArrive;
  gl_FragColor = vec4(col * uOpen * near * far * calm * (1.0 + uBoost * 0.5), 1.0);
}
`;

/**
 * A tube of receding gates behind the portal. They are real 3D geometry seen
 * through the stencil window, so they shrink in true perspective and shift with
 * parallax as the camera moves. One draw call.
 */
export class Tunnel {
  readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;

  constructor() {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < N; i++) {
      const g = new THREE.RingGeometry(R - HW, R + HW, 128, 1);
      g.translate(0, 0, -0.75 - i * GAP);
      g.setAttribute("aIdx", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(i), 1));
      parts.push(g);
    }
    const geo = mergeGeometries(parts)!;
    parts.forEach((p) => p.dispose());
    this.material = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: { uTime: { value: 0 }, uOpen: { value: 0 }, uArrive: { value: 0 }, uBoost: { value: 0 } },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    stencilWindow(this.material);
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.renderOrder = -4;
    this.mesh.frustumCulled = false;
  }

  update(time: number, open: number, windowed: boolean, arrive = 0, boost = 0) {
    const u = this.material.uniforms;
    u.uTime.value = time;
    u.uOpen.value = open;
    u.uArrive.value = arrive;
    u.uBoost.value = boost;
    setWindowed(this.material, windowed);
    this.mesh.visible = open > 0.002 && arrive < 0.999;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
