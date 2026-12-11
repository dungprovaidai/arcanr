import type * as THREE from "three";
import type { Caption } from "./caption";
import type { SparkSystem } from "./SparkSystem";

/**
 * Every animatable value of the experience lives here. The opening timeline
 * tweens the intro* fields; the journey director writes everything else as a
 * pure function of (dimension, rails, transition parameter u). Dimensions only
 * ever read it, which is what keeps forward and reverse transitions symmetric.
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
  // ── journey ──
  phase: JourneyPhase;
  /** Dimension the user currently rests in (the one being left, during a transition). */
  dim: number;
  /** Dimension whose exit is relevant right now: `dim` at rest, the origin of a running transition. */
  src: number;
  transFrom: number;
  transTo: number;
  /** Persistent rail position (0..1) of every dimension. */
  rails: number[];
  /** Continuous dimension coordinate: 0 gate … 3 archive; fractional during a transition. */
  world: number;
  approach: number; // rail of dimension 0
  cross: number; // 0..1 position on the running transition's timeline
  arrive: number; // 0..1 how settled the new dimension is
  explore: number; // rail of dimension 1 (typography dissolve)
  arrivedTime: number; // seconds spent in the current dimension
  idle: number; // seconds since the last user input
  motion: number; // 1 = full cinematic motion, ~0.25 = reduced-motion preference
  twist: number;
  ripple: number;
  rippleAmp: number;
  fade: number;
  tension: number; // 0..1 anticipation as the activation threshold nears
  streak: number; // 0..1 hyperspace streaks
  streakCol: [number, number, number];
  flashCol: [number, number, number];
  progress: number;
  // ── camera pose ──
  camX: number;
  camY: number;
  camZ: number;
  lookX: number; // look target relative to the camera
  lookY: number;
  lookZ: number;
  parallax: number;
  /** Dimension-driven camera offsets (e.g. focusing a knowledge node). Cleared every frame. */
  shiftC: [number, number, number];
  shiftL: [number, number, number];
  // ── scroll driven ──
  spinAngle: number;
  expand: number;
  warp: number;
  flash: number;
  bloom: number;
  energy: number;
  fovKick: number;
  roll: number;
}

/** Pointer state, consumed once per frame. */
export interface InputState {
  /** -1..1 */
  nx: number;
  ny: number;
  /** css px */
  px: number;
  py: number;
  /** true for exactly one frame after a click / tap. */
  click: boolean;
  /** pointer has moved at least once. */
  active: boolean;
}

/** Services the experience offers to dimensions. */
export interface Host {
  caption: Caption;
  setCursor(pointer: boolean): void;
  /** Ask the director to ease the current dimension's rail to `e`. */
  seekRail(e: number): void;
}

export interface FrameContext {
  /** Simulation time (clamped steps) and its step. */
  time: number;
  dt: number;
  /** Cinematic step: wall-clock, independent of the simulation clamp. */
  cdt: number;
  camera: THREE.PerspectiveCamera;
  state: ExperienceState;
  sparks: SparkSystem;
  pixelRatio: number;
  /** Camera z after aspect fitting. */
  camZ: number;
  scrollVelocity: number;
  phase: JourneyPhase;
  /** Smoothed pointer in -1..1. */
  mouse: THREE.Vector2;
  input: InputState;
  host: Host;
  /** Quality tier 0 (lowest) … 2. Dimensions scale particle counts / effects with it. */
  quality: number;
  viewport: { w: number; h: number };
}

/** A self-contained "world" that can be mounted in the shared scene. */
export interface Dimension {
  readonly id: string;
  readonly group: THREE.Group;
  update(ctx: FrameContext): void;
  /** Called once before the first frame that needs it so every shader / texture is already on the GPU. */
  prewarm?(renderer: THREE.WebGLRenderer): void;
  dispose(): void;
}
