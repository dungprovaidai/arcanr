import gsap from "gsap";
import * as THREE from "three";
import { GATE_SCALE, PORTAL_RADIUS } from "../dimensions/gate/config";
import { createDimensions } from "../dimensions/registry";
import { createIntro } from "./intro";
import { PostFX } from "./postprocessing";
import { CAM_START, createScrollDirector, type ScrollDirector } from "./scroll";
import { SparkSystem } from "./SparkSystem";
import type { Dimension, ExperienceState, FrameContext } from "./types";

export interface ExperienceOptions {
  canvas: HTMLCanvasElement;
  /** Holds the (only) DOM chrome: the scroll cue. */
  overlay: HTMLElement;
  /** Called if WebGL is unavailable or the context is lost for good. */
  onFatal?: () => void;
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** True when the browser can create a WebGL2 context at all. */
export function webglAvailable() {
  try {
    const c = document.createElement("canvas");
    return !!c.getContext("webgl2");
  } catch {
    return false;
  }
}

/**
 * Owns the renderer, post-processing, the shared clock and the list of
 * dimensions. Register a new Dimension in dimensions/registry.ts to extend the journey.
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
    phase: "approach",
    approach: 0,
    cross: 0,
    arrive: 0,
    explore: 0,
    arrivedTime: 0,
    motion: 1,
    twist: 0,
    ripple: 0,
    rippleAmp: 0,
    fade: 0,
    tension: 0,
    cool: 0,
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
  private readonly reduced: boolean;
  private readonly reducedMq = window.matchMedia("(prefers-reduced-motion: reduce)");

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
  private scroller?: ScrollDirector;
  private readonly lookAt = new THREE.Vector3();
  private readonly v0 = new THREE.Vector3();
  private readonly v1 = new THREE.Vector3();
  private readonly pc = new THREE.Vector2(0.5, 0.5);
  private readonly touch = { y: 0 };

  constructor(opts: ExperienceOptions) {
    this.opts = opts;
    this.reduced = this.reducedMq.matches;
    this.state.motion = this.reduced ? 0.25 : 1;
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

    this.dimensions = createDimensions(this.renderer);
    this.dimensions.forEach((d) => this.scene.add(d.group));
    this.scene.add(this.sparks.points);

    this.post = new PostFX(this.renderer, this.scene, this.camera);
    this.resize();

    window.addEventListener("resize", this.resize);
    window.addEventListener("pointermove", this.onPointer, { passive: true });
    // not passive: the page never scrolls natively, the journey director owns the gesture
    window.addEventListener("wheel", this.onWheel, { passive: false });
    window.addEventListener("touchstart", this.onTouchStart, { passive: true });
    window.addEventListener("touchmove", this.onTouchMove, { passive: false });
    window.addEventListener("keydown", this.onKey);
    document.addEventListener("visibilitychange", this.onVisibility);
    opts.canvas.addEventListener("webglcontextlost", this.onContextLost);
  }

  start() {
    // Native scrolling is off for good; the journey is driven by virtual scroll input.
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";

    this.scroller = createScrollDirector(this.state, this.opts.overlay, { reduced: this.reduced });
    this.introTl = createIntro(this.state, () => this.scroller?.enable());
    if (this.reduced) this.introTl.timeScale(3.2);

    this.prewarm();

    // a tab switch or a long stall must never fast-forward the opening
    gsap.ticker.lagSmoothing(800, 40);
    gsap.ticker.add(this.tick);

    if (new URLSearchParams(location.search).has("debug")) {
      (window as unknown as { __arcane: unknown }).__arcane = {
        state: this.state,
        seek: (c: number) => {
          this.introTl?.pause().time(c);
          this.introScale = 0;
          if (c >= 5.7) this.scroller?.enable();
        },
        /** Freeze the crossing at u (0..1) or release with null. */
        cross: (u: number | null) => this.scroller?.debugCross(u),
        go: (p: "approach" | "arrival") => this.scroller?.debugGo(p),
        push: (px: number) => this.scroller?.push(px),
        pr: (r: number) => {
          this.pixelRatio = r;
          this.resize();
        },
        info: () => this.renderer.info.render,
      };
    }
  }

  /**
   * Compile every shader program and upload every texture once, before the first frame that
   * could need them, so the crossing never stutters on a first-use compile.
   */
  private prewarm() {
    const saved = new Map<THREE.Object3D, boolean>();
    this.scene.traverse((o) => {
      saved.set(o, o.visible);
      o.visible = true;
    });
    this.dimensions.forEach((d) => d.prewarm?.(this.renderer));
    try {
      this.renderer.compile(this.scene, this.camera);
    } catch {
      /* compile is best-effort */
    }
    saved.forEach((v, o) => (o.visible = v));
  }

  /** Scrolling during the opening accelerates it. */
  private bump(amount: number) {
    if (this.state.introDone) return;
    this.introBoost = Math.min(this.introBoost + amount, 4.5);
  }

  private onWheel = (e: WheelEvent) => {
    if (e.ctrlKey) return; // pinch-zoom keeps working
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
    const dy = e.deltaY * unit;
    this.bump(clamp(Math.abs(dy) / 100, 0, 1.6) * 0.8);
    this.scroller?.push(dy);
  };
  private onTouchStart = (e: TouchEvent) => {
    this.touch.y = e.touches[0]?.clientY ?? 0;
  };
  private onTouchMove = (e: TouchEvent) => {
    e.preventDefault();
    const y = e.touches[0]?.clientY ?? 0;
    const dy = (this.touch.y - y) * 1.7;
    this.touch.y = y;
    this.bump(clamp(Math.abs(dy) / 50, 0, 1.6) * 0.8);
    this.scroller?.push(dy);
  };
  private onKey = (e: KeyboardEvent) => {
    let d = 0;
    switch (e.key) {
      case "ArrowDown": d = 110; break;
      case "ArrowUp": d = -110; break;
      case "PageDown": d = 380; break;
      case "PageUp": d = -380; break;
      case " ": d = e.shiftKey ? -380 : 380; break;
      default: return;
    }
    e.preventDefault();
    this.bump(1.4);
    this.scroller?.push(d);
  };

  private onPointer = (e: PointerEvent) => {
    this.mouse.set((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1));
  };

  private onVisibility = () => {
    // resume without a time jump; the director clamps dt, gsap's lag smoothing covers the opening
    if (!document.hidden) this.frameCount = 0;
    this.settleFrames = 0;
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.opts.onFatal?.();
  };

  private resize = () => {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h, false);
    this.post.setSize(w, h, this.pixelRatio);
    this.camera.aspect = w / h;
    // keep the whole sigil in frame on narrow viewports
    this.fit = clamp(1.7 / this.camera.aspect, 1, 2.4);
    this.camera.updateProjectionMatrix();
  };

  /** Drops resolution if the machine can't hold ~38 fps; never fights a transition. */
  private adaptQuality(dt: number) {
    if (this.settleFrames < 60) {
      this.settleFrames++;
      return;
    }
    this.frameAvg += (dt - this.frameAvg) * 0.05;
    this.frameCount++;
    if (this.frameCount > 90 && this.frameAvg > 1 / 38 && this.pixelRatio > 0.8 && this.state.phase !== "crossing") {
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
      const target = (this.reduced ? 3.2 : 1) + this.introBoost;
      this.introScale += (target - this.introScale) * (1 - Math.exp(-dt * 6));
      this.introTl.timeScale(this.introScale);
    }

    // ── journey: input → state machine → every visual parameter ──
    this.scroller?.update(dt);
    const v = Math.abs(s.progress - this.lastProgress) / dt;
    this.scrollVel += (v - this.scrollVel) * 0.12;
    this.lastProgress = s.progress;

    // ── camera ──
    const zRaw = s.camZ + s.introDolly;
    const z = zRaw > 0 ? zRaw * this.fit : zRaw;
    this.mouseS.lerp(this.mouse, 1 - Math.exp(-dt * 2.2));
    const m = s.motion;
    const infl = (0.45 + 0.55 * smooth(-8, 4, zRaw)) * (s.introDone ? 1 : 0.5 + 0.5 * smooth(2.5, 5.7, s.clock)) * (0.35 + 0.65 * m);
    const breathe = (Math.sin(this.time * 0.37) * 0.5 + Math.sin(this.time * 0.91) * 0.25) * m;
    this.camera.position.set(
      this.mouseS.x * 0.55 * infl + breathe * 0.025,
      this.mouseS.y * 0.33 * infl + Math.cos(this.time * 0.43) * 0.02 * m,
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
      scrollVelocity: s.phase === "approach" ? this.scrollVel : 0,
      phase: s.phase,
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
      twist: s.twist,
      ripR: s.ripple,
      ripAmp: s.rippleAmp,
      cool: s.cool,
      fade: s.fade,
      calm: s.arrive,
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
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.opts.canvas.removeEventListener("webglcontextlost", this.onContextLost);
    this.introTl?.kill();
    this.scroller?.kill();
    document.documentElement.style.overflow = "";
    document.body.style.overflow = "";
    this.dimensions.forEach((d) => d.dispose());
    this.sparks.dispose();
    this.post.dispose();
    this.renderer.dispose();
  }
}
