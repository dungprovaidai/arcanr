import * as THREE from "three";
import { stencilMask } from "../../engine/bake";
import { NOISE } from "../../engine/glsl";
import { GATE_SCALE, PORTAL_RADIUS } from "./config";

/** Plane half-size in portal radii. */
export const PORTAL_PLANE = 1.5;

const vert = /* glsl */ `
varying vec2 vP;
void main(){
  vP = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// shared by the stencil mask and the glowing rim, so both agree on the exact outline
const RIM = /* glsl */ `
uniform float uTime;
uniform float uOpen;
float portalRim(float ang){
  float live = 1.0 + 0.016 * sin(ang * 7.0 + uTime * 1.3)
                   + 0.011 * sin(ang * 13.0 - uTime * 2.1)
                   + 0.009 * sin(ang * 3.0 + uTime * 0.7);
  // while the dimension is being torn open the edge is ragged and unstable
  float ragged = (1.0 - uOpen) * (1.0 - uOpen) * 0.32 * (vnoise(vec3(cos(ang) * 2.6, sin(ang) * 2.6, uTime * 5.0)) - 0.35);
  return max(uOpen * (live + ragged), 0.0);
}
`;

const maskFrag = /* glsl */ `
precision highp float;
varying vec2 vP;
${NOISE}
${RIM}
void main(){
  if (uOpen < 0.002) discard;
  vec2 q = vP * ${PORTAL_PLANE.toFixed(2)};
  if (length(q) > portalRim(atan(q.y, q.x))) discard;
  gl_FragColor = vec4(0.0);
}
`;

const rimFrag = /* glsl */ `
precision highp float;
varying vec2 vP;
uniform float uSwirl;
uniform float uPulse;
uniform float uPulseAmp;
uniform float uGather;
${NOISE}
${RIM}

void main(){
  if (uOpen < 0.002) discard;
  vec2 q = vP * ${PORTAL_PLANE.toFixed(2)};
  float r = length(q);
  float ang = atan(q.y, q.x);
  float rim = portalRim(ang);
  float rd = r - rim;
  float k = clamp(r / max(rim, 1e-3), 0.0, 1.0);
  float inside = 1.0 - smoothstep(-0.012, 0.003, rd);

  // ── a veil of golden energy: logarithmic spirals hugging the edge of the window ──
  float lr = log(k + 0.06);
  float sa = ang - 2.3 * lr + uTime * 0.2;
  vec3 sp = vec3(cos(sa), sin(sa), lr * 1.6 - uTime * 0.12) * 1.5;
  float n = vnoise(sp) * 0.62 + vnoise(sp * 2.3 + 4.0) * 0.38;
  float streak = smoothstep(0.42, 0.8, n);
  float armW = smoothstep(0.35, 1.0, k) * uSwirl * (0.35 + 0.65 * smoothstep(0.0, 0.5, uOpen));
  vec3 veil = vec3(1.0, 0.50, 0.11) * streak * armW * 0.42 + vec3(1.0, 0.82, 0.52) * pow(streak, 3.0) * armW * 0.16;
  float sa2 = ang + 1.5 * lr - uTime * 0.07;
  float n2 = smoothstep(0.5, 0.85, vnoise(vec3(cos(sa2), sin(sa2), lr * 0.9 + 3.0 + uTime * 0.05) * 1.9));
  veil += vec3(0.50, 0.28, 0.85) * n2 * 0.11 * armW;

  // ── rim light: hot knife edge, inner bevel, flickering corona ──
  float flick = 0.82 + 0.18 * sin(ang * 22.0 + uTime * 3.0) * sin(ang * 5.0 - uTime * 1.4);
  float line = exp(-pow(rd / 0.02, 2.0)) * flick;
  float bevel = exp(-max(-rd, 0.0) * 15.0) * 0.34 * step(rd, 0.0);
  float fire = vnoise(vec3(ang * 4.0 + uTime * 0.9, rd * 11.0 - uTime * 2.4, uTime * 0.3));
  float corona = exp(-max(rd, 0.0) * 6.0) * (0.35 + 0.95 * fire) * 0.46 * step(0.0, rd);
  vec3 glow = vec3(1.0, 0.54, 0.13) * (line * 0.95 + bevel * 0.7 + corona * 0.8) * uOpen
            + vec3(1.0, 0.9, 0.7) * pow(line, 3.0) * 0.45
            + veil * inside;

  // tearing flash: the aperture drinks the accumulated energy as it opens
  float tear = (1.0 - uOpen) * uOpen * 4.0;
  glow += vec3(1.0, 0.8, 0.5) * exp(-r * r * 7.0) * tear * 0.9 * (0.6 + uGather * 0.6);

  // completion shock-wave rolling across the opened portal
  float pw = (r - uPulse * 0.9) / 0.05;
  glow += vec3(1.0, 0.75, 0.4) * exp(-pw * pw) * uPulseAmp * step(0.0, uPulse) * 0.5 * (1.0 - smoothstep(0.0, 1.0, uPulse));

  float edge = 1.0 - smoothstep(1.0, ${PORTAL_PLANE.toFixed(2)}, r);
  glow *= edge;

  // inner shadow: the throat of the portal gets darker toward the rim → depth
  float shadow = 0.62 * exp(-max(-rd, 0.0) * 6.5) * step(rd, 0.0) * smoothstep(0.0, 0.35, uOpen);
  gl_FragColor = vec4(glow, shadow);
}
`;

export class Portal {
  /** Writes the stencil: only pixels inside the disc show the other dimension. */
  readonly mask: THREE.Mesh;
  readonly rim: THREE.Mesh;
  private readonly rimMat: THREE.ShaderMaterial;
  private readonly maskMat: THREE.ShaderMaterial;
  private readonly uniforms = {
    uTime: { value: 0 },
    uOpen: { value: 0 },
    uSwirl: { value: 1 },
    uPulse: { value: -1 },
    uPulseAmp: { value: 0 },
    uGather: { value: 0 },
  };

  constructor() {
    this.maskMat = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: maskFrag,
      uniforms: this.uniforms,
      colorWrite: false,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
    });
    stencilMask(this.maskMat);
    this.rimMat = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: rimFrag,
      uniforms: this.uniforms,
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
    const geo = new THREE.PlaneGeometry(2, 2);
    this.mask = new THREE.Mesh(geo, this.maskMat);
    this.mask.renderOrder = -100;
    this.mask.frustumCulled = false;
    this.rim = new THREE.Mesh(geo, this.rimMat);
    this.rim.renderOrder = 1;
    this.rim.frustumCulled = false;
  }

  /** Radius of the open aperture in world units. */
  static radius(expand: number) {
    return GATE_SCALE * PORTAL_RADIUS * expand;
  }

  update(time: number, open: number, expand: number, swirl: number, pulse: number, pulseAmp: number, gather: number) {
    const u = this.uniforms;
    u.uTime.value = time;
    u.uOpen.value = open;
    u.uSwirl.value = swirl;
    u.uPulse.value = pulse;
    u.uPulseAmp.value = pulseAmp;
    u.uGather.value = gather;
    const s = GATE_SCALE * PORTAL_RADIUS * PORTAL_PLANE * expand;
    this.mask.scale.setScalar(s);
    this.rim.scale.setScalar(s);
    this.mask.visible = this.rim.visible = open > 0.002;
  }

  dispose() {
    this.mask.geometry.dispose();
    this.maskMat.dispose();
    this.rimMat.dispose();
  }
}
