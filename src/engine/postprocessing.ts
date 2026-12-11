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
    uPC: { value: new THREE.Vector2(0.5, 0.5) }, // portal centre (uv)
    uPR: { value: 0.2 }, // portal radius (screen-height units)
    uLens: { value: 0 },
    uShockR: { value: 0 },
    uShockAmp: { value: 0 },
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
    uniform vec2 uPC;
    uniform float uPR;
    uniform float uLens;
    uniform float uShockR;
    uniform float uShockAmp;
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
      // ── spatial distortion around the portal: a gravitational lens at the lip + an expanding shock ripple ──
      vec2 uv = vUv;
      vec2 d = vec2((uv.x - uPC.x) * uAspect, uv.y - uPC.y);
      float rr0 = length(d);
      vec2 n = d / (rr0 + 1e-5);
      float band = exp(-pow((rr0 - uPR * 1.07) / (uPR * 0.3 + 1e-4), 2.0));
      float disp = uLens * band * uPR * 0.16;
      float sw = exp(-pow((rr0 - uShockR) / (0.04 + uShockR * 0.07), 2.0)) * uShockAmp;
      disp += sw * 0.04;
      d -= n * disp;
      uv = uPC + vec2(d.x / uAspect, d.y);

      vec2 c = uv - 0.5;
      float rr = dot(c * vec2(uAspect, 1.0), c * vec2(uAspect, 1.0));
      float ca = 0.0012 + rr * 0.006 + uWarp * rr * 0.03 + abs(disp) * 0.35;

      vec3 col;
      if (uWarp > 0.002){
        // radial zoom blur toward the centre: the sensation of speed
        float strength = uWarp * 0.15;
        col = vec3(0.0);
        const int N = 10;
        for (int i = 0; i < N; i++){
          float t = float(i) / float(N - 1);
          vec2 suv = 0.5 + c * (1.0 - strength * t);
          col += sampleCA(suv, ca);
        }
        col /= float(N);
      } else {
        col = sampleCA(uv, ca);
      }

      // warm wash while the camera passes through the threshold
      float fl = uFlash * (1.0 - 0.55 * smoothstep(0.0, 0.5, length(c)));
      col += vec3(1.0, 0.6, 0.26) * fl * 1.1;

      col = aces(col * 0.92);
      // grade: cool, slightly lifted shadows; warm highlights
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(col * vec3(0.93, 0.99, 1.08) + vec3(0.00004, 0.00012, 0.0003), col, smoothstep(0.0, 0.3, lum));
      col = mix(col, col * vec3(1.07, 1.0, 0.9), smoothstep(0.35, 0.9, lum));
      col = pow(col, vec3(1.0 / 2.0));

      float vig = smoothstep(1.2, 0.2, length(c * vec2(uAspect * 0.8, 1.2)));
      col *= mix(0.5, 1.0, vig);

      float g = hash(vUv * 1800.0 + fract(uTime) * 91.7) - 0.5;
      col += g * 0.012;
      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `,
};

export class PostFX {
  readonly composer: EffectComposer;
  readonly bloom: UnrealBloomPass;
  private readonly final: ShaderPass;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    // the stencil buffer is what turns the portal disc into a real window
    const rt = new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType,
      depthBuffer: true,
      stencilBuffer: true,
    });
    this.composer = new EffectComposer(renderer, rt);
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

  update(
    time: number,
    o: { warp: number; flash: number; bloom: number; lens: number; shockR: number; shockAmp: number; pc: THREE.Vector2; pr: number },
  ) {
    const u = this.final.uniforms;
    u.uTime.value = time;
    u.uWarp.value = o.warp;
    u.uFlash.value = o.flash;
    u.uLens.value = o.lens;
    u.uShockR.value = o.shockR;
    u.uShockAmp.value = o.shockAmp;
    u.uPC.value.copy(o.pc);
    u.uPR.value = o.pr;
    this.bloom.strength = o.bloom;
  }

  render() {
    this.composer.render();
  }

  dispose() {
    this.composer.dispose();
  }
}
