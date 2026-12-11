import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";

const FinalShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uWarp: { value: 0 },
    uFlash: { value: 0 },
    uAspect: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uWarp;
    uniform float uFlash;
    uniform float uAspect;
    varying vec2 vUv;

    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

    vec3 aces(vec3 x){
      return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }

    vec3 sampleCA(vec2 uv, float ca){
      vec2 c = uv - 0.5;
      return vec3(
        texture2D(tDiffuse, 0.5 + c * (1.0 + ca)).r,
        texture2D(tDiffuse, uv).g,
        texture2D(tDiffuse, 0.5 + c * (1.0 - ca)).b
      );
    }

    void main(){
      vec2 c = vUv - 0.5;
      float rr = dot(c * vec2(uAspect, 1.0), c * vec2(uAspect, 1.0));
      float ca = 0.0012 + rr * 0.006 + uWarp * rr * 0.03;

      vec3 col;
      if (uWarp > 0.002){
        // radial zoom blur toward the centre: the sensation of speed
        float strength = uWarp * 0.16;
        col = vec3(0.0);
        const int N = 12;
        for (int i = 0; i < N; i++){
          float t = float(i) / float(N - 1);
          vec2 suv = 0.5 + c * (1.0 - strength * t);
          col += sampleCA(suv, ca);
        }
        col /= float(N);
      } else {
        col = sampleCA(vUv, ca);
      }

      // golden white-out at the moment of crossing
      float fl = uFlash * (1.0 - 0.55 * smoothstep(0.0, 0.5, length(c)));
      col += vec3(1.0, 0.6, 0.26) * fl * 1.1;

      col = aces(col * 0.9);
      // gentle cinematic grade: warm highlights, cool shadows
      col = mix(col, col * vec3(1.04, 0.99, 0.94), 0.5);
      col = pow(col, vec3(1.0 / 2.0));

      float vig = smoothstep(1.15, 0.25, length(c * vec2(uAspect * 0.8, 1.2)));
      col *= mix(0.55, 1.0, vig);

      float g = hash(vUv * 1800.0 + fract(uTime) * 91.7) - 0.5;
      col += g * 0.01;
      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `,
};

export class PostFX {
  readonly composer: EffectComposer;
  readonly bloom: UnrealBloomPass;
  private readonly final: ShaderPass;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.4, 0.55, 0.72);
    this.composer.addPass(this.bloom);
    this.final = new ShaderPass(FinalShader);
    this.composer.addPass(this.final);
  }

  setSize(w: number, h: number, pr: number) {
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.final.uniforms.uAspect.value = w / h;
  }

  update(time: number, warp: number, flash: number, bloom: number) {
    const u = this.final.uniforms;
    u.uTime.value = time;
    u.uWarp.value = warp;
    u.uFlash.value = flash;
    this.bloom.strength = bloom;
  }

  render() {
    this.composer.render();
  }

  dispose() {
    this.composer.dispose();
  }
}
