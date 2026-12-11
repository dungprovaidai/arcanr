import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import * as THREE from "three";
import { Beyond } from "../dimensions/beyond/Beyond";
import { ArcaneGate } from "../dimensions/gate/ArcaneGate";
import { createIntro } from "./intro";
import { PostFX } from "./postprocessing";
import { createScrollDirector } from "./scroll";
import { SparkSystem } from "./SparkSystem";
import type { Dimension, ExperienceState, FrameContext } from "./types";

export interface ExperienceOptions {
  canvas: HTMLCanvasElement;
  overlay: HTMLElement;
  runway: HTMLElement;
}

const BASE_CAM_Z = 11.8;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * Owns the renderer, post-processing, the shared clock and the list of
 * dimensions. Add a new Dimension to `this.dimensions` to extend the journey.
 */
export class Experience {
  readonly state: ExperienceState = {
    clock: 0,
    portalOpen: 0,
    pulse: -1,
    pulseAmp: 0,
    introDolly: 2.6,
    introGlow: 0,
    introBloom: 0,
    introFlash: 0,
    introDone: false,
    progress: 0,
    camZ: BASE_CAM_Z,
    spin: 1,
    expand: 1,
    warp: 0,
    flash: 0,
    bloom: 0.4,
    energy: 1,
  };

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(38, 1, 0.05, 1500);
  private readonly post: PostFX;
  private readonly sparks = new SparkSystem();
  private readonly dimensions: Dimension[];
  private readonly opts: ExperienceOptions;

  private time = 0;
  private pixelRatio: number;
  private fit = 1;
  private mouse = new THREE.Vector2();
  private mouseS = new THREE.Vector2();
  private lastProgress = 0;
  private scrollVel = 0;
  private frameAvg = 1 / 60;
  private frameCount = 0;
  private qualityLocked = false;
  private disposed = false;
  private introTl?: gsap.core.Timeline;
  private scroller?: ReturnType<typeof createScrollDirector>;
  private readonly lookAt = new THREE.Vector3();

  constructor(opts: ExperienceOptions) {
    this.opts = opts;
    this.renderer = new THREE.WebGLRenderer({
      canvas: opts.canvas,
      antialias: false,
      alpha: false,
      powerPreference: "high-performance",
      stencil: false,
    });
    this.renderer.setClearColor(0x000000, 1);
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    this.renderer.setPixelRatio(this.pixelRatio);

    this.dimensions = [new Beyond(), new ArcaneGate()];
    this.dimensions.forEach((d) => this.scene.add(d.group));
    this.scene.add(this.sparks.points);

    this.post = new PostFX(this.renderer, this.scene, this.camera);
    this.resize();

    window.addEventListener("resize", this.resize);
    window.addEventListener("pointermove", this.onPointer, { passive: true });
  }

  start() {
    history.scrollRestoration = "manual";
    window.scrollTo(0, 0);
    // Scrolling is locked until the portal has opened.
    document.documentElement.style.overflow = "hidden";

    this.scroller = createScrollDirector(this.state, this.opts.overlay, this.opts.runway);
    this.introTl = createIntro(this.state, () => {
      document.documentElement.style.overflow = "";
      ScrollTrigger.refresh();
      const hint = this.opts.overlay.querySelector("[data-hint]");
      if (hint) gsap.to(hint, { opacity: 1, duration: 1.6, ease: "power2.out", delay: 0.4 });
    });
    this.introTl.timeScale(1.12);

    gsap.ticker.lagSmoothing(0);
    gsap.ticker.add(this.tick);
  }

  private onPointer = (e: PointerEvent) => {
    this.mouse.set((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1));
  };

  private resize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h, false);
    this.post.setSize(w, h, this.pixelRatio);
    this.camera.aspect = w / h;
    // keep the whole sigil in frame on narrow viewports
    this.fit = clamp(1.7 / this.camera.aspect, 1, 2.4);
    this.camera.updateProjectionMatrix();
  };

  private adaptQuality(dt: number) {
    if (this.qualityLocked) return;
    this.frameAvg += (dt - this.frameAvg) * 0.05;
    this.frameCount++;
    if (this.frameCount > 90 && this.frameAvg > 1 / 38 && this.pixelRatio > 0.8) {
      this.pixelRatio = Math.max(0.75, this.pixelRatio - 0.25);
      this.frameCount = 0;
      this.frameAvg = 1 / 60;
      this.resize();
    }
  }

  private tick = (_t: number, deltaMs: number) => {
    if (this.disposed) return;
    const dt = clamp(deltaMs / 1000, 0.001, 0.05);
    this.time += dt;
    const s = this.state;

    // scroll velocity (progress units / s), smoothed
    const v = Math.abs(s.progress - this.lastProgress) / dt;
    this.scrollVel += (v - this.scrollVel) * 0.12;
    this.lastProgress = s.progress;

    // ── camera ──
    const zRaw = s.camZ + s.introDolly;
    const z = zRaw > 0 ? zRaw * this.fit : zRaw;
    this.mouseS.lerp(this.mouse, 1 - Math.exp(-dt * 2.2));
    const infl = smooth(-3, 3, zRaw) * (s.introDone ? 1 : 0.5 + 0.5 * smooth(8, 12, s.clock));
    this.camera.position.set(this.mouseS.x * 0.5 * infl, this.mouseS.y * 0.3 * infl, z);
    this.lookAt.set(this.mouseS.x * 0.14 * infl, this.mouseS.y * 0.09 * infl, z - 10);
    this.camera.lookAt(this.lookAt);
    this.camera.rotateZ(Math.sin(this.time * 0.17) * 0.006 * infl + s.warp * 0.035);
    const fov = 38 + s.warp * 16;
    if (Math.abs(fov - this.camera.fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.updateMatrixWorld();

    // ── world ──
    this.sparks.update(this.time, this.pixelRatio);
    const ctx: FrameContext = {
      time: this.time,
      dt,
      camera: this.camera,
      state: s,
      sparks: this.sparks,
      pixelRatio: this.pixelRatio,
      camZ: z,
      scrollVelocity: this.scrollVel,
    };
    for (const d of this.dimensions) d.update(ctx);

    // ── post ──
    this.post.update(this.time, s.warp, s.flash + s.introFlash, s.bloom + s.introBloom);
    this.post.render();

    this.adaptQuality(dt);
  };

  dispose() {
    this.disposed = true;
    gsap.ticker.remove(this.tick);
    window.removeEventListener("resize", this.resize);
    window.removeEventListener("pointermove", this.onPointer);
    this.introTl?.kill();
    this.scroller?.kill();
    document.documentElement.style.overflow = "";
    this.dimensions.forEach((d) => d.dispose());
    this.sparks.dispose();
    this.post.dispose();
    this.renderer.dispose();
  }
}
