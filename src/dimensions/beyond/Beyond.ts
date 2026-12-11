import * as THREE from "three";
import { COSMOS, NOISE } from "../../engine/glsl";
import { Starfield } from "../../engine/Starfield";
import type { Dimension, FrameContext } from "../../engine/types";

const vert = /* glsl */ `
varying vec3 vWorld;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const frag = /* glsl */ `
precision highp float;
varying vec3 vWorld;
uniform float uTime;
uniform float uReveal;
${NOISE}
${COSMOS}
void main(){
  vec3 dir = normalize(vWorld - cameraPosition);
  gl_FragColor = vec4(cosmos(dir) * uReveal, 1.0);
}
`;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Dimension 1 — the infinite dark cosmos beyond the portal. A sky dome that
 * evaluates exactly the same function the portal window shows, plus real 3D
 * stars and golden dust that the camera flies through.
 */
export class Beyond implements Dimension {
  readonly id = "beyond";
  readonly group = new THREE.Group();
  private readonly dome: THREE.Mesh;
  private readonly domeMat: THREE.ShaderMaterial;
  private readonly stars = new Starfield({
    count: 5200, near: 2, far: 300, spread: 90, size: [0.7, 2.4], warm: 0.07, drift: 0,
  });
  private readonly dust = new Starfield({
    count: 420, near: 1.5, far: 40, spread: 9, size: [1.4, 3.6], warm: 0.75, drift: 0.35, sizeScale: 1.2,
  });

  constructor() {
    this.domeMat = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: { uTime: { value: 0 }, uReveal: { value: 0 } },
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 20), this.domeMat);
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    this.group.add(this.dome, this.stars.points, this.dust.points);
  }

  update(ctx: FrameContext) {
    const z = ctx.camZ;
    // The dome only becomes visible once the portal disc fills the whole frame,
    // so the hand-over between "window" and "world" is invisible.
    const reveal = 1 - smooth(1.2, 2.8, z);
    const starVis = 1 - smooth(1.6, 3.2, z);
    this.domeMat.uniforms.uTime.value = ctx.time;
    this.domeMat.uniforms.uReveal.value = reveal;
    this.dome.visible = reveal > 0.001;
    this.dome.position.copy(ctx.camera.position);
    this.stars.update(ctx.time, ctx.pixelRatio, starVis);
    this.dust.update(ctx.time, ctx.pixelRatio, starVis);
  }

  dispose() {
    this.dome.geometry.dispose();
    this.domeMat.dispose();
    this.stars.dispose();
    this.dust.dispose();
  }
}
