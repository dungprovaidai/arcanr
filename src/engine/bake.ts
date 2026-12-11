import * as THREE from "three";
import { COSMOS_BAKE, NOISE } from "./glsl";

/**
 * One-off procedural baking. The expensive noise work (nebulae, galaxy) runs a
 * single time into render targets; at run time those are only sampled, which
 * keeps the per-frame cost of the "other dimension" almost flat.
 */

const quadVert = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

/** Bakes the deep cosmos into a cube map. */
export function bakeCosmosCube(renderer: THREE.WebGLRenderer, size = 512): THREE.CubeTexture {
  const rt = new THREE.WebGLCubeRenderTarget(size, {
    type: THREE.HalfFloatType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
  });
  const scene = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vDir;
      ${NOISE}
      ${COSMOS_BAKE}
      void main(){ gl_FragColor = vec4(cosmosBake(normalize(vDir)), 1.0); }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), mat);
  scene.add(mesh);
  const cam = new THREE.CubeCamera(0.1, 100, rt);
  const prevAuto = renderer.autoClear;
  renderer.autoClear = true;
  cam.update(renderer, scene);
  renderer.autoClear = prevAuto;
  mesh.geometry.dispose();
  mat.dispose();
  return rt.texture;
}

export interface SlabPalette {
  a: [number, number, number];
  b: [number, number, number];
  c: [number, number, number];
  seed: number;
  scale: number;
  gain: number;
}

/**
 * Bakes a soft nebula slab (premultiplied colour + dust-lane alpha). Edges fall
 * to zero so the quad never reads as a rectangle.
 */
export function bakeNebulaSlab(renderer: THREE.WebGLRenderer, pal: SlabPalette, size = 1024): THREE.Texture {
  const rt = new THREE.WebGLRenderTarget(size, size, {
    type: THREE.HalfFloatType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
  });
  const mat = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uA: { value: new THREE.Vector3(...pal.a) },
      uB: { value: new THREE.Vector3(...pal.b) },
      uC: { value: new THREE.Vector3(...pal.c) },
      uSeed: { value: pal.seed },
      uScale: { value: pal.scale },
      uGain: { value: pal.gain },
    },
    vertexShader: quadVert,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform vec3 uA, uB, uC;
      uniform float uSeed, uScale, uGain;
      ${NOISE}
      void main(){
        vec2 c = vUv * 2.0 - 1.0;
        vec2 p = c * uScale + uSeed * 17.0;
        float w = fbm2(p);
        float n = fbm2(p * 1.35 + w * 2.4 + uSeed);
        float body = smoothstep(0.34, 0.86, n);
        float fil = pow(1.0 - abs(2.0 * fbm2(p * 2.2 - w * 1.6 + 5.0) - 1.0), 5.0);
        float tint = fbm2(p * 0.55 + 9.0);
        vec3 col = mix(uA, uB, smoothstep(0.3, 0.75, tint)) * body;
        col += uC * fil * body * body * 0.9;
        float edge = 1.0 - smoothstep(0.55, 1.0, length(c));
        edge *= edge;
        float lane = smoothstep(0.5, 0.82, fbm2(p * 1.9 + 31.0)) * body;
        float alpha = lane * 0.5 * edge;
        gl_FragColor = vec4(col * edge * uGain, alpha);
      }
    `,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  const scene = new THREE.Scene();
  scene.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const prevRT = renderer.getRenderTarget();
  const prevClear = renderer.getClearAlpha();
  renderer.setClearColor(0x000000, 0);
  renderer.setRenderTarget(rt);
  renderer.clear();
  renderer.render(scene, cam);
  renderer.setRenderTarget(prevRT);
  renderer.setClearColor(0x000000, prevClear);
  quad.geometry.dispose();
  mat.dispose();
  rt.texture.anisotropy = 4;
  return rt.texture;
}

/** Stencil helpers: the portal disc writes 1, the other dimension tests it. */
export function stencilMask(m: THREE.Material) {
  m.stencilWrite = true;
  m.stencilRef = 1;
  m.stencilFunc = THREE.AlwaysStencilFunc;
  m.stencilZPass = THREE.ReplaceStencilOp;
  m.stencilFail = THREE.KeepStencilOp;
  m.stencilZFail = THREE.KeepStencilOp;
  m.stencilWriteMask = 0xff;
}
export function stencilWindow(m: THREE.Material) {
  m.stencilWrite = true;
  m.stencilRef = 1;
  m.stencilFunc = THREE.EqualStencilFunc;
  m.stencilZPass = THREE.KeepStencilOp;
  m.stencilFail = THREE.KeepStencilOp;
  m.stencilZFail = THREE.KeepStencilOp;
  m.stencilWriteMask = 0x00;
}
/** Once the camera has crossed the threshold the window mask is lifted. */
export function setWindowed(m: THREE.Material, windowed: boolean) {
  m.stencilFunc = windowed ? THREE.EqualStencilFunc : THREE.AlwaysStencilFunc;
}
