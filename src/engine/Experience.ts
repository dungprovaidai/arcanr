import gsap from "gsap";
import * as THREE from "three";
import { Beyond } from "../dimensions/beyond/Beyond";
import { ArcaneGate } from "../dimensions/gate/ArcaneGate";
import { GATE_SCALE, PORTAL_RADIUS } from "../dimensions/gate/config";
import { createIntro } from "./intro";
import { PostFX } from "./postprocessing";
import { CAM_START, createScrollDirector } from "./scroll";
import { SparkSystem } from "./SparkSystem";
import type { Dimension, ExperienceState, FrameContext } from "./types";

export interface ExperienceOptions {
  canvas: HTMLCanvasElement;
  overlay: HTMLElement;
  runway: HTMLElement;
}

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
    crack: 0,
    gather: 0,
    pulse: -1,
    pulseAmp: 0,
    shock: 0,
    introDolly: 3.2,
    introGlow: 0,
    introBloom: 0,
    introFlash: 0,
    introRoll: 0.05,
    hint: 0,
    introDone: false,
    progress: 0,
    camZ: CAM_START,
    spinAngle: 0,
    expand: 1,
    warp: 0,
    flash: 0,
    bloom: 0.4,
    energy: 1,
    fovKick: 0,
    roll: 0,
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
  private readonly mouse = new THREE.Vector2();
  private readonly mouseS = new THREE.Vector2();
  private lastProgress = 0;
  private scrollVel = 0;
  private frameAvg = 1 / 60;
  private frameCount = 0;
  private settleFrames = 0;
  private disposed = false;
  private introTl?: gsap.core.Timeline;
  private introBoost = 0;
  private introScale = 1;
  private scroller?: ReturnType<typeof createScrollDirector>;
  private readonly lookAt = new THREE.Vector3();
  private readonly v0 = new THREE.Vector3();
  private readonly v1 = new THREE.Vector3();
  private readonly pc = new THREE.Vector2(0.5, 0.5);
  private readonly touch = { y: 0 };

  constructor(opts: ExperienceOptions) {
    this.opts = opts;
    this.renderer = new THREE.WebGLRenderer({
      canvas: opts.canvas,
      antialias: false,
      alpha: false,
      powerPreference: "high-performance",
      stencil: true,
    });
    this.renderer.setClearColor(0x000000, 1);
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    this.renderer.setPixelRatio(this.pixelRatio);

    this.dimensions = [new Beyond(this.renderer), new ArcaneGate()];
    this.dimensions.forEach((d) => this.scene.add(d.group));
    this.scene.add(this.sparks.points);

    this.post = new PostFX(this.renderer, this.scene, this.camera);
    this.resize();

    window.addEventListener("resize", this.resize);
    window.addEventListener("pointermove", this.onPointer, { passive: true });
    window.addEventListener("wheel", this.onWheel, { passive: true });
    window.addEventListener("touchstart", this.onTouchStart, { passive: true });
    window.addEventListener("touchmove", this.onTouchMove, { passive: true });
    window.addEventListener("keydown", this.onKey);
  }

  start() {
    history.scrollRestoration = "manual";
    window.scrollTo(0, 0);
    // Scrolling is locked until the portal has opened; instead, any scroll gesture
    // fast-forwards the opening (see bump()).
    document.documentElement.style.overflow = "hidden";

    this.scroller = createScrollDirector(this.state, this.opts.overlay, this.opts.runway);
    this.introTl = createIntro(this.state, () => {
      document.documentElement.style.overflow = "";
    });

    gsap.ticker.lagSmoothing(0);
    gsap.ticker.add(this.tick);

    if (new URLSearchParams(location.search).has("debug")) {
      (window as unknown as { __arcane: unknown }).__arcane = {
        state: this.state,
        seek: (c: number) => {
          this.introTl?.pause().time(c);
          this.introScale = 0;
        },
        snap: (p: number) => {
          document.documentElement.style.overflow = "";
          window.scrollTo(0, p * (document.documentElement.scrollHeight - window.innerHeight));
          this.scroller?.snap(p);
        },
        pr: (r: number) => {
          this.pixelRatio = r;
          this.resize();
        },
      };
    }
  }

  /** Scrolling during the opening accelerates it. */
  private bump(amount: number) {
    if (this.state.introDone) return;
    this.introBoost = Math.min(this.introBoost + amount, 4.5);
  }
  private onWheel = (e: WheelEvent) => this.bump(clamp(Math.abs(e.deltaY) / 100, 0, 1.6) * 0.8);
  private onTouchStart = (e: TouchEvent) => {
    this.touch.y = e.touches[0]?.clientY ?? 0;
  };
  private onTouchMove = (e: TouchEvent) => {
    const y = e.touches[0]?.clientY ?? 0;
    this.bump(clamp(Math.abs(y - this.touch.y) / 50, 0, 1.6) * 0.8);
    this.touch.y = y;
  };
  private onKey = (e: KeyboardEvent) => {
    if ([" ", "ArrowDown", "ArrowUp", "PageDown", "PageUp", "Enter"].includes(e.key)) this.bump(1.4);
  };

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

  /** Drops resolution if the machine can't hold ~38 fps; never fights the opening hitch. */
  private adaptQuality(dt: number) {
    if (this.settleFrames < 45) {
      this.settleFrames++;
      return;
    }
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

    // ── opening: scrolling accelerates it, then the boost decays ──
    if (!s.introDone && this.introTl && this.introScale !== 0) {
      this.introBoost *= Math.exp(-dt * 0.55);
      const target = 1 + this.introBoost;
      this.introScale += (target - this.introScale) * (1 - Math.exp(-dt * 6));
      this.introTl.timeScale(this.introScale);
    }

    // ── scroll → state (spring-smoothed, pure function of progress) ──
    this.scroller?.update(dt);
    const v = Math.abs(s.progress - this.lastProgress) / dt;
    this.scrollVel += (v - this.scrollVel) * 0.12;
    this.lastProgress = s.progress;

    // ── camera ──
    const zRaw = s.camZ + s.introDolly;
    const z = zRaw > 0 ? zRaw * this.fit : zRaw;
    this.mouseS.lerp(this.mouse, 1 - Math.exp(-dt * 2.2));
    const infl = (0.3 + 0.7 * smooth(-8, 4, zRaw)) * (s.introDone ? 1 : 0.5 + 0.5 * smooth(2.5, 5.7, s.clock));
    const breathe = Math.sin(this.time * 0.37) * 0.5 + Math.sin(this.time * 0.91) * 0.25;
    this.camera.position.set(
      this.mouseS.x * 0.55 * infl + breathe * 0.025,
      this.mouseS.y * 0.33 * infl + Math.cos(this.time * 0.43) * 0.02,
      z,
    );
    this.lookAt.set(this.mouseS.x * 0.15 * infl, this.mouseS.y * 0.1 * infl, z - 10);
    this.camera.lookAt(this.lookAt);
    this.camera.rotateZ(Math.sin(this.time * 0.17) * 0.005 * infl + s.roll + s.introRoll + s.warp * 0.02);
    const fov = 38 + s.fovKick + s.warp * 4;
    if (Math.abs(fov - this.camera.fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.updateMatrixWorld();

    // ── world ──
    const ctx: FrameContext = {
      time: this.time,
      dt,
      camera: this.camera,
      state: s,
      sparks: this.sparks,
      pixelRatio: this.pixelRatio,
      camZ: z,
      scrollVelocity: this.scrollVel,
      mouse: this.mouseS,
    };
    for (const d of this.dimensions) d.update(ctx);
    this.sparks.update(this.time, this.pixelRatio);

    // ── post: project the portal so distortion hugs its lip ──
    const rp = GATE_SCALE * PORTAL_RADIUS * s.expand;
    this.v0.set(0, 0, 0).project(this.camera);
    this.v1.set(rp, 0, 0).project(this.camera);
    const aspect = this.camera.aspect;
    const prScreen = Math.hypot(((this.v1.x - this.v0.x) * aspect) / 2, (this.v1.y - this.v0.y) / 2);
    this.pc.set((this.v0.x + 1) / 2, (this.v0.y + 1) / 2);
    const lensOn = z > 0.9 ? smooth(0.9, 3.5, z) : 0;
    const shockActive = s.shock > 0.001 && s.shock < 0.999 && z > 1.5;
    this.post.update(this.time, {
      warp: s.warp,
      flash: s.flash + s.introFlash,
      bloom: s.bloom + s.introBloom,
      lens: s.portalOpen * lensOn * (0.7 + 0.5 * (1 - s.portalOpen) + 0.3 * s.gather),
      shockR: prScreen * 0.9 + s.shock * Math.min(1.4, prScreen * 5),
      shockAmp: shockActive ? Math.pow(1 - s.shock, 1.6) * lensOn : 0,
      pc: this.pc,
      pr: Math.min(prScreen, 3),
    });
    this.post.render();

    this.adaptQuality(dt);
  };

  dispose() {
    this.disposed = true;
    gsap.ticker.remove(this.tick);
    window.removeEventListener("resize", this.resize);
    window.removeEventListener("pointermove", this.onPointer);
    window.removeEventListener("wheel", this.onWheel);
    window.removeEventListener("touchstart", this.onTouchStart);
    window.removeEventListener("touchmove", this.onTouchMove);
    window.removeEventListener("keydown", this.onKey);
    this.introTl?.kill();
    this.scroller?.kill();
    document.documentElement.style.overflow = "";
    this.dimensions.forEach((d) => d.dispose());
    this.sparks.dispose();
    this.post.dispose();
    this.renderer.dispose();
  }
}
