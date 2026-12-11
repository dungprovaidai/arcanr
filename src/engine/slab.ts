import * as THREE from "three";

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
uniform vec3 uTint;
void main(){
  vec2 c = vUv - 0.5;
  float a = uTime * uSpeed;
  float cs = cos(a), sn = sin(a);
  vec2 uv = mat2(cs, -sn, sn, cs) * c + 0.5;
  vec4 t = texture2D(uMap, uv);
  gl_FragColor = vec4(t.rgb * uTint, t.a) * uFade;
}
`;

export interface Slab {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  t0: number;
}

/** A soft, slowly rotating nebula quad (premultiplied, additive-ish). Rendered without the portal stencil. */
export function createSlab(tex: THREE.Texture, size: number, x: number, y: number, z: number, speed: number, roll: number, tint: [number, number, number]): Slab {
  const mat = new THREE.ShaderMaterial({
    vertexShader: slabVert,
    fragmentShader: slabFrag,
    uniforms: {
      uMap: { value: tex },
      uFade: { value: 1 },
      uTime: { value: roll / speed },
      uSpeed: { value: speed },
      uTint: { value: new THREE.Vector3(...tint) },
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
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
  mesh.position.set(x, y, z);
  mesh.renderOrder = -8;
  mesh.frustumCulled = false;
  return { mesh, mat, t0: roll / speed };
}
