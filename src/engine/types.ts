import type * as THREE from "three";
import type { SparkSystem } from "./SparkSystem";

/**
 * Every animatable value of the experience lives here. GSAP timelines (the
 * opening sequence and the scroll director) tween these numbers; dimensions
 * only ever read them. This keeps scroll-in and scroll-out perfectly symmetric.
 */
export interface ExperienceState {
  // ── opening sequence ──
  clock: number; // drawing clock, seconds
  portalOpen: number; // 0..1
  pulse: number; // radius of the completion shock-wave in layer units
  pulseAmp: number;
  introDolly: number; // extra camera distance that eases away on load
  introGlow: number; // 0..1 swell of the gate's light during the opening
  introBloom: number;
  introFlash: number;
  introDone: boolean;
  // ── scroll driven ──
  progress: number; // 0..1 raw scroll progress (smoothed by scrub)
  camZ: number;
  spin: number; // multiplier of mandala rotation speed
  expand: number; // portal disc scale
  warp: number; // radial blur / fov kick
  flash: number; // golden white-out at the crossing
  bloom: number;
  energy: number; // overall brightness of the gate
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
}

/** A self-contained "world" that can be mounted in the shared scene. */
export interface Dimension {
  readonly id: string;
  readonly group: THREE.Group;
  update(ctx: FrameContext): void;
  dispose(): void;
}
