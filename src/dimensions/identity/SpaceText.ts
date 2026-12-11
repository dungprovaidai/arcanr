import * as THREE from "three";
import { setWindowed, stencilWindow } from "../../engine/bake";
import { NOISE } from "../../engine/glsl";
import type { Chapter } from "../../content/chapters";

const vert = /* glsl */ `
varying vec2 vUv;
varying float vView;
void main(){
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vView = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

const frag = /* glsl */ `
precision highp float;
varying vec2 vUv;
varying float vView;
uniform sampler2D uMap;
uniform float uReveal;
uniform float uDissolve;
uniform float uGain;
uniform float uSeed;
${NOISE}
void main(){
  // the words condense out of the dark: a grainy left-to-right front, a focus pull and a little chromatic slip
  float n = vnoise2(vUv * vec2(10.0, 3.0) + uSeed * 7.0);
  float sweep = vUv.x * 0.55 + n * 0.45;
  float k = clamp((uReveal * 1.6 - sweep) / 0.6, 0.0, 1.0);
  k = k * k * (3.0 - 2.0 * k);
  float dis = uDissolve;
  float bias = (1.0 - k) * 5.0 + dis * 3.5;
  float slip = (1.0 - k) * 0.005 + dis * 0.0018;
  vec2 uv = vUv + vec2(0.0, (1.0 - k) * 0.025);
  vec4 c = texture2D(uMap, uv, bias);
  float r = texture2D(uMap, uv + vec2(slip, 0.0), bias).r;
  float b = texture2D(uMap, uv - vec2(slip, 0.0), bias).b;
  vec3 rgb = vec3(r, c.g, b);
  float near = smoothstep(0.7, 3.2, vView);
  float a = k * (1.0 - dis) * near * uGain;
  gl_FragColor = vec4(rgb * a, c.a * a);
}
`;

interface Item {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  tex: THREE.CanvasTexture;
  y: number;
  depth: number;
  delay: number;
  dur: number;
  seed: number;
}

const SERIF = '"Cormorant Garamond", "Cormorant", "Iowan Old Style", Georgia, serif';
const SANS = '"Jost", "Helvetica Neue", Arial, sans-serif';

/** Width of the title plane in world units (the canvas is 2048 px wide). */
const TITLE_W = 10.4;

/**
 * The introduction, set as three planes at slightly different depths *inside* the new dimension.
 * Textures are rasterised once from the loaded web fonts (mipmapped, so the shader can pull focus
 * with a mip bias); the camera's own parallax and the post-processing therefore act on the words
 * exactly like on everything else in the world.
 */
export class SpaceText {
  readonly group = new THREE.Group();
  private items: Item[] = [];
  private disposed = false;

  constructor(
    private readonly chapter: Chapter,
    private readonly anchorZ: number,
    maxAniso: number,
  ) {
    const ready = async () => {
      try {
        await Promise.race([
          Promise.all([
            document.fonts.load(`300 120px ${SERIF}`),
            document.fonts.load(`italic 300 120px ${SERIF}`),
            document.fonts.load(`400 40px ${SERIF}`),
            document.fonts.load(`300 40px ${SANS}`),
          ]),
          new Promise((r) => setTimeout(r, 3500)),
        ]);
      } catch {
        /* fall back to system serif */
      }
      if (!this.disposed) this.build(maxAniso);
    };
    void ready();
  }

  private canvas(w: number, h: number) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d")!;
    ctx.clearRect(0, 0, w, h);
    ctx.textBaseline = "alphabetic";
    return { c, ctx };
  }

  private tex(c: HTMLCanvasElement, aniso: number) {
    const t = new THREE.CanvasTexture(c);
    t.premultiplyAlpha = true;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = Math.min(8, aniso);
    t.needsUpdate = true;
    return t;
  }

  private add(c: HTMLCanvasElement, width: number, y: number, depth: number, gain: number, delay: number, dur: number, aniso: number) {
    const tex = this.tex(c, aniso);
    const height = (width * c.height) / c.width;
    const seed = Math.random() * 10;
    const mat = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: {
        uMap: { value: tex },
        uReveal: { value: 0 },
        uDissolve: { value: 0 },
        uGain: { value: gain },
        uSeed: { value: seed },
      },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    stencilWindow(mat);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
    mesh.renderOrder = 10;
    mesh.frustumCulled = false;
    mesh.visible = false;
    this.group.add(mesh);
    this.items.push({ mesh, mat, tex, y, depth, delay, dur, seed });
  }

  private build(aniso: number) {
    const { title, eyebrow, statement } = this.chapter;

    // ── title: words in light serif, the last in italic ──
    {
      const { c, ctx } = this.canvas(2048, 512);
      const fit = (size: number) => {
        let total = 0;
        const parts = title.map((w, i) => {
          ctx.font = `${i === title.length - 1 ? "italic " : ""}300 ${size}px ${SERIF}`;
          const wd = ctx.measureText(w).width;
          total += wd;
          return { w, wd, italic: i === title.length - 1 };
        });
        const space = size * 0.24;
        total += space * (title.length - 1);
        return { parts, total, space };
      };
      let size = 300;
      let f = fit(size);
      if (f.total > 1860) {
        size = Math.floor((size * 1860) / f.total);
        f = fit(size);
      }
      let x = (2048 - f.total) / 2;
      const base = 256 + size * 0.3;
      ctx.fillStyle = "rgb(246,236,214)";
      for (const p of f.parts) {
        ctx.font = `${p.italic ? "italic " : ""}300 ${size}px ${SERIF}`;
        ctx.fillText(p.w, x, base);
        x += p.wd + f.space;
      }
      this.add(c, TITLE_W, 0.35, 0, 1.0, 0.9, 2.6, aniso);
    }

    // ── eyebrow: tracked small caps ──
    {
      const { c, ctx } = this.canvas(2048, 128);
      const text = eyebrow.toUpperCase();
      let size = 40;
      const track = () => size * 0.52;
      const measure = () => {
        ctx.font = `300 ${size}px ${SANS}`;
        let w = 0;
        for (const ch of text) w += ctx.measureText(ch).width + track();
        return w - track();
      };
      while (measure() > 1500 && size > 16) size -= 2;
      ctx.font = `300 ${size}px ${SANS}`;
      let x = (2048 - measure()) / 2;
      ctx.fillStyle = "rgb(226,170,96)";
      for (const ch of text) {
        ctx.fillText(ch, x, 78);
        x += ctx.measureText(ch).width + track();
      }
      this.add(c, 6.9, 2.05, 0.7, 0.95, 0.35, 2.0, aniso);
    }

    // ── statement: wrapped, quiet ──
    {
      const { c, ctx } = this.canvas(2048, 384);
      const size = 60;
      ctx.font = `400 ${size}px ${SERIF}`;
      const words = statement.split(/\s+/);
      const lines: string[] = [];
      let cur = "";
      for (const w of words) {
        const test = cur ? `${cur} ${w}` : w;
        if (ctx.measureText(test).width > 1380 && cur) {
          lines.push(cur);
          cur = w;
        } else cur = test;
      }
      if (cur) lines.push(cur);
      const shown = lines.slice(0, 3);
      const lh = size * 1.5;
      let y = 192 - ((shown.length - 1) * lh) / 2 + size * 0.3;
      ctx.fillStyle = "rgb(238,226,204)";
      ctx.textAlign = "center";
      for (const ln of shown) {
        ctx.fillText(ln, 1024, y);
        y += lh;
      }
      this.add(c, 6.4, -1.75, 0.35, 0.74, 2.1, 2.4, aniso);
    }
  }

  /** Make textures resident on the GPU before the first frame that needs them. */
  prewarm(renderer: THREE.WebGLRenderer) {
    for (const it of this.items) renderer.initTexture(it.tex);
  }

  update(time: number, aspect: number, arrivedTime: number, presence: number, dissolve: number, camZ: number, windowed: boolean) {
    // keep the whole composition inside narrow viewports
    const s = Math.min(1, (aspect * 6.9 * 1.25) / TITLE_W);
    for (const it of this.items) {
      const reveal = THREE.MathUtils.smoothstep(arrivedTime - it.delay, 0, it.dur) * presence;
      const u = it.mat.uniforms;
      u.uReveal.value = reveal;
      u.uDissolve.value = dissolve;
      setWindowed(it.mat, windowed);
      it.mesh.visible = reveal > 0.001 && dissolve < 0.999;
      it.mesh.scale.setScalar(s);
      // a slow float: the words are part of the drifting world, not a flat overlay
      it.mesh.position.set(
        Math.sin(time * 0.17 + it.seed) * 0.05,
        it.y * s + Math.sin(time * 0.23 + it.seed * 2.0) * 0.05,
        this.anchorZ + it.depth,
      );
    }
    void camZ;
  }

  dispose() {
    this.disposed = true;
    for (const it of this.items) {
      it.mesh.geometry.dispose();
      it.mat.dispose();
      it.tex.dispose();
    }
    this.items = [];
  }
}
