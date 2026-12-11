import * as THREE from "three";
import { COSMOS, NOISE } from "../../engine/glsl";
import { GATE_SCALE, PORTAL_RADIUS } from "./config";

const vert = /* glsl */ `
varying vec2 vP;
varying vec3 vWorld;
void main(){
  vP = position.xy;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const frag = /* glsl */ `
precision highp float;
varying vec2 vP;
varying vec3 vWorld;
uniform float uTime;
uniform float uOpen;
uniform float uSwirl;
uniform float uPulse;
uniform float uPulseAmp;
${NOISE}
${COSMOS}

void main(){
  if (uOpen < 0.002) discard;
  vec2 q = vP * 1.3;
  float r = length(q);
  float ang = atan(q.y, q.x);

  // living, slightly turbulent event horizon
  float rim = uOpen * (1.0 + 0.016 * sin(ang * 7.0 + uTime * 1.3)
                           + 0.011 * sin(ang * 13.0 - uTime * 2.1)
                           + 0.009 * sin(ang * 3.0 + uTime * 0.7));
  float k = clamp(r / max(rim, 1e-3), 0.0, 1.0);
  float inside = 1.0 - smoothstep(rim - 0.012, rim + 0.003, r);

  // ── spatial distortion: look through the window into the cosmos ──
  vec3 dir = normalize(vWorld - cameraPosition);
  float tw = uSwirl * (3.4 * pow(1.0 - k, 1.4) + 0.06 * uTime);
  float cs = cos(tw);
  float sn = sin(tw);
  dir.xy = mat2(cs, -sn, sn, cs) * dir.xy;
  dir.xy *= mix(1.0, mix(0.42, 1.0, k), uSwirl);
  vec3 sky = cosmos(normalize(dir));
  float skyGain = mix(1.0, 0.7 + 0.3 * k, uSwirl);

  // ── logarithmic spiral of golden energy ──
  float lr = log(k + 0.06);
  float sa = ang - 2.3 * lr + uTime * 0.2;
  vec3 sp = vec3(cos(sa) * 1.3, sin(sa) * 1.3, lr * 1.6 - uTime * 0.12);
  float n = fbm3(sp * 1.5);
  float streak = smoothstep(0.42, 0.82, n);
  float armW = (0.22 + 0.78 * smoothstep(0.0, 1.0, k)) * uSwirl;
  vec3 arms = vec3(1.0, 0.50, 0.11) * streak * armW * 0.7
            + vec3(1.0, 0.82, 0.52) * pow(streak, 3.0) * armW * 0.3;
  // slower, deeper secondary layer for parallax depth
  float sa2 = ang + 1.5 * lr - uTime * 0.07;
  vec3 sp2 = vec3(cos(sa2) * 0.9, sin(sa2) * 0.9, lr * 0.9 + 3.0 + uTime * 0.05);
  float n2 = smoothstep(0.5, 0.85, fbm3(sp2 * 1.8));
  arms += vec3(0.55, 0.30, 0.85) * n2 * 0.16 * armW * (1.0 - k * 0.6);

  float core = exp(-k * k * 9.0);
  vec3 col = sky * skyGain + arms + vec3(0.10, 0.07, 0.28) * core * 0.4 * uSwirl;

  // ── rim light ──
  float rd = r - rim;
  float flick = 0.8 + 0.2 * sin(ang * 22.0 + uTime * 3.0) * sin(ang * 5.0 - uTime * 1.4);
  float rimGlow = exp(-pow(rd / 0.026, 2.0)) * flick;
  float innerGlow = exp(-max(-rd, 0.0) * 16.0) * 0.28 * step(rd, 0.0);
  float outerGlow = exp(-max(rd, 0.0) * 9.0) * 0.16 * step(0.0, rd);
  vec3 rimCol = vec3(1.0, 0.55, 0.14);
  vec3 glow = rimCol * (rimGlow * 1.1 + innerGlow + outerGlow) * uOpen
            + vec3(1.0, 0.9, 0.7) * pow(rimGlow, 3.0) * 0.35;

  // completion shock-wave rolling across the opened portal
  float pw = (r - uPulse * 0.9) / 0.05;
  glow += vec3(1.0, 0.75, 0.4) * exp(-pw * pw) * uPulseAmp * step(0.0, uPulse) * 0.8 * (1.0 - smoothstep(0.0, 1.0, uPulse));

  float edge = 1.0 - smoothstep(1.0, 1.3, max(abs(q.x), abs(q.y)));
  glow *= edge;
  gl_FragColor = vec4(col * inside + glow, inside);
}
`;

export class Portal {
  readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;

  constructor() {
    this.material = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: {
        uTime: { value: 0 },
        uOpen: { value: 0 },
        uSwirl: { value: 1 },
        uPulse: { value: -1 },
        uPulseAmp: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.mesh.renderOrder = 1;
    this.mesh.frustumCulled = false;
  }

  update(time: number, open: number, expand: number, swirl: number, pulse: number, pulseAmp: number) {
    const u = this.material.uniforms;
    u.uTime.value = time;
    u.uOpen.value = open;
    u.uSwirl.value = swirl;
    u.uPulse.value = pulse;
    u.uPulseAmp.value = pulseAmp;
    this.mesh.scale.setScalar(GATE_SCALE * PORTAL_RADIUS * 1.3 * expand);
    this.mesh.visible = open > 0.002;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
