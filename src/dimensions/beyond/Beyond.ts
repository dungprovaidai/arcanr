import * as THREE from "three";
import { bakeCosmosCube, bakeNebulaSlab, setWindowed, stencilWindow } from "../../engine/bake";
import { NOISE, SKY_STARS } from "../../engine/glsl";
import { Starfield } from "../../engine/Starfield";
import type { Dimension, FrameContext } from "../../engine/types";
import { newPaletteOut, paletteAt } from "../layout";

const domeVert = /* glsl */ `
varying vec3 vWorld;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const domeFrag = /* glsl */ `
precision highp float;
varying vec3 vWorld;
uniform float uTime;
uniform samplerCube uCube;
uniform vec3 uTint;
uniform float uRot;
${NOISE}
${SKY_STARS}
void main(){
  vec3 dir = normalize(vWorld - cameraPosition);
  // every dimension turns the same cosmos to a different quarter of the sky
  float cr = cos(uRot), sr = sin(uRot);
  dir.xz = mat2(cr, -sr, sr, cr) * dir.xz;
  vec3 col = textureCube(uCube, dir).rgb;
  float s = starLayer(dir, 46.0, 0.88, 0.07, uTime) + starLayer(dir, 96.0, 0.92, 0.08, uTime) * 0.7;
  vec3 tint = mix(vec3(1.0, 0.93, 0.80), vec3(0.75, 0.85, 1.0), hash13(floor(dir * 46.0)));
  col += tint * s * 0.7;
  col = col * 0.32 + tint * s * 0.2;
  gl_FragColor = vec4(col * uTint, 1.0);
}
`;

const slabVert = /* glsl */ `
varying vec2 vUv;
void main(){
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const slabFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uMap;
uniform float uFade;
uniform float uTime;
uniform float uSpeed;
void main(){
  vec2 c = vUv - 0.5;
  float a = uTime * uSpeed;
  float cs = cos(a), sn = sin(a);
  vec2 uv = mat2(cs, -sn, sn, cs) * c + 0.5;
  vec4 t = texture2D(uMap, uv);
  gl_FragColor = vec4(t.rgb * 0.36, t.a) * uFade;
}
`;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

interface Slab {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  z: number;
  t0: number;
}

/**
 * Dimension 1 — the infinite cosmos beyond the portal. Everything here is real
 * 3D content that is only revealed through the portal's stencil window until the
 * camera crosses; afterwards the mask lifts and the same scene simply surrounds
 * the viewer, so there is no hand-over to notice.
 *
 *   • a baked cube-map dome (nebulae, band, a distant spiral galaxy) + sky stars
 *   • six baked nebula slabs at different depths → true parallax
 *   • 3D star and dust volumes the camera flies through
 */
export class Beyond implements Dimension {
  readonly id = "beyond";
  readonly group = new THREE.Group();
  private readonly dome: THREE.Mesh;
  private readonly domeMat: THREE.ShaderMaterial;
  private readonly slabs: Slab[] = [];
  private readonly textures: THREE.Texture[] = [];
  private readonly cube: THREE.CubeTexture;
  private readonly pal = newPaletteOut();
  private readonly stars = new Starfield({
    count: 6800, near: 2, far: 300, spread: 90, cone: [3.5, 0.62], size: [0.7, 2.4], warm: 0.07, drift: 0,
  });
  private readonly dust = new Starfield({
    count: 520, near: 1.5, far: 46, spread: 9, cone: [2.2, 0.42], size: [1.4, 3.6], warm: 0.75, drift: 0.35, sizeScale: 1.2,
  });

  constructor(renderer: THREE.WebGLRenderer) {
    this.cube = bakeCosmosCube(renderer, 512);
    this.domeMat = new THREE.ShaderMaterial({
      vertexShader: domeVert,
      fragmentShader: domeFrag,
      uniforms: { uTime: { value: 0 }, uCube: { value: this.cube }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uRot: { value: 0 } },
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
    });
    stencilWindow(this.domeMat);
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 20), this.domeMat);
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    this.group.add(this.dome);

    // nebula slabs: warm-violet, teal-indigo, deep rose
    const texA = bakeNebulaSlab(renderer, { a: [0.05, 0.03, 0.16], b: [0.03, 0.09, 0.2], c: [0.28, 0.12, 0.35], seed: 1.3, scale: 2.2, gain: 1.0 });
    const texB = bakeNebulaSlab(renderer, { a: [0.1, 0.035, 0.12], b: [0.2, 0.08, 0.04], c: [0.45, 0.2, 0.08], seed: 4.1, scale: 2.0, gain: 0.9 });
    const texC = bakeNebulaSlab(renderer, { a: [0.02, 0.07, 0.14], b: [0.05, 0.05, 0.2], c: [0.12, 0.3, 0.45], seed: 7.7, scale: 2.5, gain: 1.0 });
    this.textures.push(texA, texB, texC);
    const defs: [THREE.Texture, number, number, number, number, number, number][] = [
      // tex, z, size, x, y, rot speed, roll
      [texB, -8, 24, 2.6, -1.2, 0.006, 0.4],
      [texA, -15, 42, -6, 3.2, -0.004, 2.0],
      [texC, -26, 64, 5, 4, 0.004, 4.1],
      [texA, -42, 96, -11, -5, -0.003, 1.2],
      [texB, -70, 150, 2, 6, 0.0025, 3.0],
      [texC, -120, 240, 14, -8, -0.002, 5.3],
    ];
    for (const [tex, z, size, x, y, spd, roll] of defs) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: slabVert,
        fragmentShader: slabFrag,
        uniforms: { uMap: { value: tex }, uFade: { value: 1 }, uTime: { value: roll / spd }, uSpeed: { value: spd } },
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
      stencilWindow(mat);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
      mesh.position.set(x, y, z);
      mesh.renderOrder = -8;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.slabs.push({ mesh, mat, z, t0: roll / spd });
    }

    stencilWindow(this.stars.material);
    stencilWindow(this.dust.material);
    this.group.add(this.stars.points, this.dust.points);
  }

  update(ctx: FrameContext) {
    const z = ctx.camZ;
    const windowed = z > 0.45;
    this.domeMat.uniforms.uTime.value = ctx.time;
    paletteAt(ctx.state.world, this.pal);
    (this.domeMat.uniforms.uTint.value as THREE.Vector3).set(...this.pal.tint);
    this.domeMat.uniforms.uRot.value = this.pal.rot;
    setWindowed(this.domeMat, windowed);
    setWindowed(this.stars.material, windowed);
    setWindowed(this.dust.material, windowed);
    this.dome.position.copy(ctx.camera.position);

    // before the portal has any aperture there is nothing to show
    const open = ctx.state.portalOpen;
    const visible = !windowed || open > 0.002;
    this.dome.visible = visible;
    this.stars.update(ctx.time, ctx.pixelRatio, visible ? 1 : 0);
    this.dust.update(ctx.time, ctx.pixelRatio, visible ? 1 : 0);

    for (const s of this.slabs) {
      // slabs dissolve as the camera approaches / passes them, so flying through never pops
      const fade = smooth(1.0, 8.0, z - s.z);
      s.mat.uniforms.uFade.value = fade;
      s.mat.uniforms.uTime.value = s.t0 + ctx.time;
      setWindowed(s.mat, windowed);
      s.mesh.visible = visible && fade > 0.003;
    }
  }

  dispose() {
    this.dome.geometry.dispose();
    this.domeMat.dispose();
    this.slabs.forEach((s) => {
      s.mesh.geometry.dispose();
      s.mat.dispose();
    });
    this.textures.forEach((t) => t.dispose());
    this.cube.dispose();
    this.stars.dispose();
    this.dust.dispose();
  }
}
