import * as THREE from "three";
import { NOISE } from "../../engine/glsl";
import { GATE_SCALE, PORTAL_RADIUS } from "./config";

const K = 3.2; // plane half-size in portal radii
const NA = 30; // angular cell count (periodic)

const vert = /* glsl */ `
varying vec2 vP;
void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

const frag = /* glsl */ `
precision highp float;
varying vec2 vP;
uniform float uTime;
uniform float uCrack;
uniform float uAlpha;
uniform float uOpen;
${NOISE}

const float NA = ${NA}.0;
const float TAU = 6.28318530718;

void main(){
  vec2 q = vP * ${K.toFixed(1)};
  float r = length(q);
  if (r < 0.96 || r > 3.0) discard;
  float ang = atan(q.y, q.x);
  float lr = log(r);

  // cells live in (angle, log-radius): a spider-web of shards radiating from the portal
  vec2 u = vec2(ang / TAU * NA, lr * 5.0);
  vec3 wp = vec3(cos(ang) * 1.7, sin(ang) * 1.7, lr * 2.4);
  u += (vec2(vnoise(wp), vnoise(wp + 11.3)) - 0.5) * 0.7;
  vec2 iu = floor(u);
  vec2 fu = fract(u);

  float md = 8.0;
  vec2 mr = vec2(0.0);
  vec2 mg = vec2(0.0);
  for (int j = -1; j <= 1; j++){
    for (int i = -1; i <= 1; i++){
      vec2 g = vec2(float(i), float(j));
      vec2 c = iu + g;
      c.x = mod(c.x, NA);
      vec2 rr = g + hash22(c) - fu;
      float dd = dot(rr, rr);
      if (dd < md){ md = dd; mr = rr; mg = g; }
    }
  }
  vec2 cA = iu + mg;
  cA.x = mod(cA.x, NA);
  float edge = 8.0;
  vec2 cB = cA;
  for (int j = -1; j <= 1; j++){
    for (int i = -1; i <= 1; i++){
      vec2 g = mg + vec2(float(i), float(j));
      vec2 c = iu + g;
      c.x = mod(c.x, NA);
      vec2 rr = g + hash22(c) - fu;
      vec2 df = rr - mr;
      if (dot(df, df) > 1e-5){
        float e = dot(0.5 * (mr + rr), normalize(df));
        if (e < edge){ edge = e; cB = c; }
      }
    }
  }

  float pair = hash12(cA + cB + 3.7);       // symmetric per-edge random
  float keep = step(0.34, pair);              // not every border cracks
  float t = (r - 1.0) / 2.0;
  float head = uCrack * 1.4 - t - pair * 0.45;
  float reveal = smoothstep(0.0, 0.06, head);
  float front = exp(-pow(head / 0.07, 2.0));

  float px = length(vec2(dFdx(vP.x), dFdy(vP.x))) * ${K.toFixed(1)};
  float aa = px * 5.0 / r;
  float taper = 1.0 - 0.55 * smoothstep(0.0, 1.0, t);
  float core = 1.0 - smoothstep(0.0, aa * 1.25 + 0.016 * taper, edge);
  float halo = exp(-edge * 11.0) * 0.55;
  float fade = exp(-(r - 1.0) * 1.9);
  float run = 0.62 + 0.38 * sin(r * 9.0 - uTime * 3.4 + pair * 30.0);

  float inten = keep * reveal * fade * (run + front * 2.6);
  vec3 col = vec3(1.0, 0.45, 0.08) * halo * inten * 0.7
           + vec3(1.0, 0.68, 0.3) * core * inten * 1.6
           + vec3(0.55, 0.45, 1.0) * halo * halo * inten * 0.35;
  // light seeping out through the rupture right at the lip of the portal
  col += vec3(1.0, 0.6, 0.2) * exp(-(r - 1.0) * 14.0) * uCrack * 0.15 * smoothstep(0.0, 0.3, uOpen);
  gl_FragColor = vec4(col * uAlpha, 1.0);
}
`;

export class Fractures {
  readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;

  constructor() {
    this.material = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: {
        uTime: { value: 0 },
        uCrack: { value: 0 },
        uAlpha: { value: 1 },
        uOpen: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.mesh.renderOrder = 3;
    this.mesh.frustumCulled = false;
    this.mesh.position.z = 0.02;
  }

  update(time: number, crack: number, open: number, expand: number, camZ: number, energy: number) {
    const u = this.material.uniforms;
    u.uTime.value = time;
    u.uCrack.value = crack;
    u.uOpen.value = open;
    // after the intro the fractures settle into a slow, living flicker
    const settled = Math.min(1, Math.max(0, (crack - 0.9) * 10));
    const near = Math.min(1, Math.max(0, (camZ - 1.0) / 3.0));
    u.uAlpha.value = (1 - 0.62 * settled) * energy * near * near * (3 - 2 * near);
    this.mesh.scale.setScalar(GATE_SCALE * PORTAL_RADIUS * K * expand);
    this.mesh.visible = crack > 0.003 && camZ > 1.0;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
