import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { setWindowed, stencilWindow } from "../../engine/bake";
import { GATE_SCALE, PORTAL_RADIUS } from "./config";

const N = 18;
const GAP = 0.9; // spacing between gates, world units
const R = GATE_SCALE * PORTAL_RADIUS * 0.985;
const HW = 0.085; // half width of a gate band, world units
const LEN = 0.75 + N * GAP; // length of the passage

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
uniform float uCharge;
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
  gl_FragColor = vec4(col * uOpen * near * far * calm * (1.0 + uBoost * 0.5 + uCharge * 0.35), 1.0);
}
`;

// ── energy trails: slow helices of light that run the length of the passage ──
const TRAILS = 64;
const SEGS = 28;

const trailVert = /* glsl */ `
attribute float aT;
attribute float aSeed;
varying float vT;
varying float vSeed;
varying float vView;
void main(){
  vT = aT;
  vSeed = aSeed;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vView = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;
const trailFrag = /* glsl */ `
precision highp float;
varying float vT;
varying float vSeed;
varying float vView;
uniform float uTime;
uniform float uOpen;
uniform float uArrive;
uniform float uBoost;
uniform float uCharge;
void main(){
  float along = vT * ${LEN.toFixed(2)};
  float speed = 2.2 + vSeed * 2.4 + uBoost * 7.0;
  float p = pow(0.5 + 0.5 * sin(along * (0.55 + vSeed * 0.5) - uTime * speed + vSeed * 40.0), 10.0);
  float base = 0.035 + 0.05 * vSeed;
  vec3 col = mix(vec3(1.0, 0.5, 0.12), vec3(1.0, 0.86, 0.58), p) * (base + p * 0.9);
  float fade = (1.0 - vT * 0.8) * smoothstep(0.1, 1.6, vView) * (1.0 - smoothstep(8.0, 14.0, vView) * 0.8);
  gl_FragColor = vec4(col * fade * uOpen * (1.0 - uArrive) * (1.0 + uBoost * 0.7 + uCharge * 0.5), 1.0);
}
`;

/**
 * The passage behind the portal: a tube of receding gates plus slow helical trails of energy. They are
 * real 3D geometry seen through the stencil window, so they shrink in true perspective and shift with
 * parallax as the camera moves; once the camera has crossed, the window lifts and the passage simply
 * surrounds the traveller until it dissolves.
 */
export class Tunnel {
  readonly mesh = new THREE.Group();
  private readonly gates: THREE.Mesh;
  private readonly trails: THREE.LineSegments;
  private readonly materials: THREE.ShaderMaterial[] = [];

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
    const uniforms = () => ({
      uTime: { value: 0 },
      uOpen: { value: 0 },
      uArrive: { value: 0 },
      uBoost: { value: 0 },
      uCharge: { value: 0 },
    });
    const gateMat = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: uniforms(),
      transparent: true,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    stencilWindow(gateMat);
    this.gates = new THREE.Mesh(geo, gateMat);
    this.gates.renderOrder = -4;
    this.gates.frustumCulled = false;

    // trails
    const pos = new Float32Array(TRAILS * SEGS * 2 * 3);
    const aT = new Float32Array(TRAILS * SEGS * 2);
    const aSeed = new Float32Array(TRAILS * SEGS * 2);
    let rng = 777;
    const rand = () => ((rng = (rng * 1664525 + 1013904223) >>> 0) / 4294967296);
    let o = 0;
    for (let i = 0; i < TRAILS; i++) {
      const a0 = (i / TRAILS) * Math.PI * 2 + rand() * 0.08;
      const rad = R * (0.62 + 0.36 * Math.pow(rand(), 0.7));
      const twist = (rand() - 0.5) * 0.5; // radians of helix per world unit... gentle
      const seed = rand();
      for (let k = 0; k < SEGS; k++) {
        for (let e = 0; e < 2; e++) {
          const t = (k + e) / SEGS;
          const z = -0.2 - t * LEN;
          const a = a0 + twist * t * 6.0;
          pos[o * 3] = Math.cos(a) * rad;
          pos[o * 3 + 1] = Math.sin(a) * rad;
          pos[o * 3 + 2] = z;
          aT[o] = t;
          aSeed[o] = seed;
          o++;
        }
      }
    }
    const tg = new THREE.BufferGeometry();
    tg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    tg.setAttribute("aT", new THREE.BufferAttribute(aT, 1));
    tg.setAttribute("aSeed", new THREE.BufferAttribute(aSeed, 1));
    const trailMat = new THREE.ShaderMaterial({
      vertexShader: trailVert,
      fragmentShader: trailFrag,
      uniforms: uniforms(),
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    stencilWindow(trailMat);
    this.trails = new THREE.LineSegments(tg, trailMat);
    this.trails.renderOrder = -3;
    this.trails.frustumCulled = false;

    this.materials.push(gateMat, trailMat);
    this.mesh.add(this.gates, this.trails);
  }

  update(time: number, open: number, windowed: boolean, arrive = 0, boost = 0, charge = 0) {
    for (const m of this.materials) {
      const u = m.uniforms;
      u.uTime.value = time;
      u.uOpen.value = open;
      u.uArrive.value = arrive;
      u.uBoost.value = boost;
      u.uCharge.value = charge;
      setWindowed(m, windowed);
    }
    this.mesh.visible = open > 0.002 && arrive < 0.999;
  }

  dispose() {
    this.gates.geometry.dispose();
    this.trails.geometry.dispose();
    this.materials.forEach((m) => m.dispose());
  }
}
