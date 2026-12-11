import * as THREE from "three";

const vert = /* glsl */ `
varying vec2 vP;
varying float vView;
void main(){
  vP = position.xy;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vView = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

const frag = /* glsl */ `
precision highp float;
varying vec2 vP;
varying float vView;
uniform float uTime;
uniform float uI;
uniform float uFill;
uniform vec3 uColor;
const float TAU = 6.28318530718;
float ln(float d, float w, float aa){ return 1.0 - smoothstep(w, w + aa, abs(d)); }
void main(){
  float r = length(vP);
  if (r > 1.0) discard;
  float ang = atan(vP.y, vP.x);
  float aa = fwidth(r) * 1.5 + 1e-4;
  float pulse = pow(0.5 + 0.5 * cos(ang - uTime * 1.6), 5.0);
  float v = 0.0;
  v += ln(r - 0.96, 0.005, aa) * (0.7 + 1.4 * pulse);
  v += ln(r - 0.86, 0.0035, aa) * smoothstep(0.3, 0.5, abs(sin(ang * 30.0 + uTime * 0.35))) * 0.9;
  v += step(0.9, r) * step(r, 0.945) * smoothstep(0.82, 0.93, abs(sin(ang * 60.0))) * 0.6;
  // two counter-rotating triangles: the hexagram of a passage
  for (int k = 0; k < 2; k++){
    float rot = uTime * (k == 0 ? 0.14 : -0.14) + float(k) * 1.0471976;
    float sector = TAU / 3.0;
    float q = mod(ang + rot + sector * 0.5, sector) - sector * 0.5;
    float d = r * cos(q) - 0.37;
    v += ln(d, 0.0032, aa) * step(r, 0.745) * 0.95;
  }
  v += ln(r - 0.47, 0.003, aa) * 0.7;
  v += ln(r - 0.12, 0.003, aa) * 0.9;
  float glow = exp(-abs(r - 0.96) * 16.0) * 0.18 + exp(-r * r * 3.0) * 0.1;
  float fill = exp(-r * r * 2.6) * uFill;
  vec3 hot = mix(uColor, vec3(1.0, 0.92, 0.78), 0.55);
  vec3 col = uColor * (v + glow) * uI * 1.25 + hot * fill * 0.38 * (0.35 + 0.65 * smoothstep(0.0, 0.9, r));
  col *= smoothstep(0.15, 2.6, vView) * (1.0 - smoothstep(0.93, 1.0, r) * 0.0);
  gl_FragColor = vec4(col, 1.0);
}
`;

/**
 * The sigil that hangs ahead at the end of a dimension's rail. It kindles as the camera closes in
 * (anticipation) and its centre fills with the colour of the dimension it leads to.
 */
export class ExitGate {
  readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;

  constructor(radius: number, color: [number, number, number]) {
    this.material = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: {
        uTime: { value: 0 },
        uI: { value: 0 },
        uFill: { value: 0 },
        uColor: { value: new THREE.Color(color[0], color[1], color[2]) },
      },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.mesh.scale.setScalar(radius);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    this.mesh.visible = false;
  }

  update(time: number, intensity: number, fill: number) {
    const u = this.material.uniforms;
    u.uTime.value = time;
    u.uI.value = intensity;
    u.uFill.value = fill;
    this.mesh.visible = intensity > 0.003;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
