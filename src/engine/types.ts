import type * as THREE from "three";
import type { SparkSystem } from "./SparkSystem";

/**
 * Every animatable value of the experience lives here. The opening timeline
 * tweens the intro* fields; the scroll director writes the scroll fields as a
 * pure function of smoothed progress. Dimensions only ever read them, which is
 * what keeps forward and backward scrolling perfectly symmetric.
 */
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
  // ── scroll driven (pure function of progress) ──
  progress: number; // 0..1 spring-smoothed scroll progress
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
  /** Smoothed pointer in -1..1. */
  mouse: THREE.Vector2;
}

/** A self-contained "world" that can be mounted in the shared scene. */
export interface Dimension {
  readonly id: string;
  readonly group: THREE.Group;
  update(ctx: FrameContext): void;
  dispose(): void;
}
