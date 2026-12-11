import type * as THREE from "three";
import type { SparkSystem } from "./SparkSystem";

/**
 * Every animatable value of the experience lives here. The opening timeline
 * tweens the intro* fields; the scroll director writes the scroll fields as a
 * pure function of smoothed progress. Dimensions only ever read them, which is
 * what keeps forward and backward scrolling perfectly symmetric.
 */
export type JourneyPhase = "approach" | "crossing" | "arrival" | "reverse";

export interface ExperienceState {
  // ── opening sequence ──
  clock: number; // drawing clock, seconds
  portalOpen: number; // 0..1 iris
  crack: number; // 0..1 propagation of dimensional fractures
  gather: number; // 0..1 energy accumulating at the core
  pulse: number; // radius of the completion shock-wave in layer units
  pulseAmp: number;
  shock: number; // 0..1 screen-space ripple leaving the portal
  introDolly: number; // extra camera distance that eases away on load
  introGlow: number; // 0..1 swell of the gate's light
  introBloom: number;
  introFlash: number;
  introRoll: number;
  hint: number; // 0..1 availability of the scroll cue
  introDone: boolean;
  // ── journey state machine (see scroll.ts) ──
  phase: JourneyPhase;
  approach: number; // 0..1 spring-smoothed progress of the approach phase
  cross: number; // 0..1 position on the cinematic crossing timeline (pure-function parameter)
  arrive: number; // 0..1 how settled / silent the new dimension is
  explore: number; // 0..1 user-driven drift inside the new dimension
  arrivedTime: number; // seconds spent in the dimension (drives typography)
  motion: number; // 1 = full cinematic motion, ~0.25 = reduced-motion preference
  twist: number; // spatial twist during the crossing
  ripple: number; // 0..1 radius of the dimensional shock ring leaving the viewer
  rippleAmp: number;
  fade: number; // 0..1 fade-through-black (reduced-motion crossing)
  tension: number; // 0..1 anticipation as the activation threshold nears
  cool: number; // 0..1 colour grade: warm gate → cool dimension
  // ── scroll driven (pure function of the journey) ──
  progress: number; // legacy 0..1 overall journey progress (debug / dev)
  camZ: number;
  spinAngle: number; // scroll-coupled extra rotation of the mandala layers
  expand: number; // portal disc scale
  warp: number; // radial blur / fov kick
  flash: number; // warm wash at the crossing
  bloom: number;
  energy: number; // overall brightness of the gate
  fovKick: number;
  roll: number;
}

export interface FrameContext {
  time: number;
  dt: number;
  camera: THREE.PerspectiveCamera;
  state: ExperienceState;
  sparks: SparkSystem;
  pixelRatio: number;
  /** Camera z after aspect fitting. */
  camZ: number;
  scrollVelocity: number;
  /** Journey phase this frame. */
  phase: JourneyPhase;
  /** Smoothed pointer in -1..1. */
  mouse: THREE.Vector2;
}

/** A self-contained "world" that can be mounted in the shared scene. */
export interface Dimension {
  readonly id: string;
  readonly group: THREE.Group;
  update(ctx: FrameContext): void;
  /** Called once before the first frame so every shader / texture is already on the GPU. */
  prewarm?(renderer: THREE.WebGLRenderer): void;
  dispose(): void;
}
