import { projects } from "../content/projects";

/**
 * The geometry of the whole journey in one place: where every dimension lives in the shared world,
 * the camera rail inside each of them, the colour grade of each atmosphere and the style of each
 * magical transition. The journey director (engine/scroll.ts) is a pure consumer of this table, so a
 * new chapter is a new entry here + a Dimension in the registry — the engine itself does not change.
 */

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const S = (t: number) => {
  t = clamp01(t);
  return t * t * (3 - 2 * t);
};
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// ── world layout (all dimensions sit on the -z axis, far enough apart never to see each other) ──
export const CAM_START = 13.4;
export const APPROACH_END_Z = 3.0;
export const ARRIVE_Z = -11.5; // Dimension 01 arrival
export const D1_DEPTH = 4.4;
export const D1_EXIT_Z = ARRIVE_Z - D1_DEPTH - 9.5; // sigil that leads to the Multiverse
export const D2_ORIGIN = -400;
export const D3_ORIGIN = -900;
export const D3_RADIUS = 31;

/** Camera pose: position, look target *relative* to the position, and how much pointer parallax applies. */
export interface Pose {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  par: number;
}
export const newPose = (): Pose => ({ x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: -10, par: 1 });

// ── Dimension 02: portal slots + camera waypoints (derived from content/projects.ts) ──
export interface PortalSlot {
  x: number;
  y: number;
  z: number; // local to D2_ORIGIN
}
export const portalSlots = (n: number): PortalSlot[] =>
  Array.from({ length: n }, (_, i) => ({
    x: (i % 2 === 0 ? -1 : 1) * (3.3 + ((i * 37) % 5) * 0.22),
    y: Math.sin(i * 1.7) * 0.8,
    z: -17 - i * 15,
  }));

interface Waypoint {
  cx: number; cy: number; cz: number;
  lx: number; ly: number; lz: number;
}
const slots2 = portalSlots(projects.length);
const wp2: Waypoint[] = [{ cx: 0, cy: 0, cz: D2_ORIGIN, lx: 0, ly: 0, lz: D2_ORIGIN - 10 }];
for (const s of slots2) {
  wp2.push({
    cx: s.x * 0.42, cy: s.y * 0.4, cz: D2_ORIGIN + s.z + 11.8,
    lx: s.x, ly: s.y - 1.0, lz: D2_ORIGIN + s.z,
  });
}
const endZ2 = D2_ORIGIN + slots2[slots2.length - 1].z - 10;
wp2.push({ cx: 0, cy: 0, cz: endZ2, lx: 0, ly: 0, lz: endZ2 - 10 });
export const D2_EXIT_Z = endZ2 - 9.5;
/** Rail value at which the camera rests in front of portal i. */
export const portalStation = (i: number) => (i + 1) / (wp2.length - 1);
export const D2_SEGMENTS = wp2.length - 1;

export interface DimDef {
  id: string;
  index: number;
  eyebrow: string;
  name: string;
  /** Scroll distance (virtual px) of the whole rail. */
  railPx: number;
  /** Spring stiffness of the rail (rad/s). */
  omega: number;
  /** The rail can never be pushed past this. */
  railMax: number;
  /** Rail progress (the camera's *actual* position) at which the exit transition commits. */
  activation: number;
  /** Rail progress at which anticipation starts to build. */
  anticipation: number;
  pose(e: number, out: Pose): void;
}

const NO_EXIT = 9;

export const DIMS: DimDef[] = [
  {
    id: "gate", index: 0, eyebrow: "Dimension 00", name: "The Gateway",
    railPx: 1250, omega: 7, railMax: 0.42, activation: 0.3, anticipation: 0.05,
    pose(e, o) {
      o.x = 0; o.y = 0; o.z = lerp(CAM_START, APPROACH_END_Z, e);
      o.rx = 0; o.ry = 0; o.rz = -10; o.par = 1;
    },
  },
  {
    id: "identity", index: 1, eyebrow: "Dimension 01", name: "Identity",
    railPx: 950, omega: 4.2, railMax: 1, activation: 0.965, anticipation: 0.6,
    pose(e, o) {
      o.x = 0; o.y = 0; o.z = ARRIVE_Z - D1_DEPTH * e;
      o.rx = 0; o.ry = 0; o.rz = -10; o.par = 1;
    },
  },
  {
    id: "multiverse", index: 2, eyebrow: "Dimension 02", name: "The Multiverse",
    railPx: 420 * (wp2.length - 1), omega: 4.4, railMax: 1, activation: 0.975, anticipation: 0.9,
    pose(e, o) {
      const s = clamp01(e) * (wp2.length - 1);
      const i = Math.min(Math.floor(s), wp2.length - 2);
      const f = S(S(s - i)); // the camera lingers at every portal
      const a = wp2[i], b = wp2[i + 1];
      o.x = lerp(a.cx, b.cx, f); o.y = lerp(a.cy, b.cy, f); o.z = lerp(a.cz, b.cz, f);
      o.rx = lerp(a.lx, b.lx, f) - o.x; o.ry = lerp(a.ly, b.ly, f) - o.y; o.rz = lerp(a.lz, b.lz, f) - o.z;
      o.par = 0.5;
    },
  },
  {
    id: "archive", index: 3, eyebrow: "Dimension 03", name: "The Archive",
    railPx: 2200, omega: 3.6, railMax: 1, activation: NO_EXIT, anticipation: NO_EXIT,
    pose(e, o) {
      const yaw = e * Math.PI * 1.15;
      const R = D3_RADIUS - 6 * Math.sin(e * Math.PI);
      o.x = Math.sin(yaw) * R;
      o.y = 3.2 * Math.sin(e * Math.PI * 1.0) - 0.0;
      o.z = D3_ORIGIN + Math.cos(yaw) * R;
      o.rx = -o.x; o.ry = -o.y; o.rz = D3_ORIGIN - o.z;
      o.par = 0.35;
    },
  },
];

// ── atmospheres ──
export interface Palette {
  shadow: [number, number, number]; // added to the shadows by the final grade
  desat: number;
  vig: number; // vignette floor (lower = darker corners)
  bloom: number;
  tint: [number, number, number]; // multiplies the cosmos dome
  rot: number; // rotates the cosmos dome so no two dimensions share a sky
  accent: [number, number, number];
}
export const PALETTES: Palette[] = [
  { shadow: [0, 0, 0], desat: 0, vig: 0.5, bloom: 0.4, tint: [1, 1, 1], rot: 0, accent: [1.0, 0.58, 0.16] },
  { shadow: [-0.0006, 0.0006, 0.003], desat: 0.12, vig: 0.42, bloom: 0.3, tint: [1, 1, 1], rot: 0, accent: [0.5, 0.62, 1.0] },
  { shadow: [0.0032, 0.0, 0.0046], desat: 0.08, vig: 0.4, bloom: 0.36, tint: [0.55, 0.36, 0.7], rot: 2.3, accent: [0.74, 0.5, 1.0] },
  { shadow: [-0.0008, 0.003, 0.0034], desat: 0.14, vig: 0.38, bloom: 0.38, tint: [0.62, 1.12, 1.2], rot: 4.2, accent: [0.3, 0.9, 0.85] },
];

export interface PaletteOut {
  shadow: [number, number, number];
  tint: [number, number, number];
  accent: [number, number, number];
  desat: number; vig: number; bloom: number; rot: number;
}
export const newPaletteOut = (): PaletteOut => ({
  shadow: [0, 0, 0], tint: [1, 1, 1], accent: [1, 1, 1], desat: 0, vig: 0.5, bloom: 0.4, rot: 0,
});
export function paletteAt(world: number, out: PaletteOut): PaletteOut {
  const w = Math.min(PALETTES.length - 1, Math.max(0, world));
  const i = Math.min(Math.floor(w), PALETTES.length - 2);
  const f = w - i;
  const a = PALETTES[i], b = PALETTES[i + 1];
  for (let k = 0; k < 3; k++) {
    out.shadow[k] = lerp(a.shadow[k], b.shadow[k], f);
    out.tint[k] = lerp(a.tint[k], b.tint[k], f);
    out.accent[k] = lerp(a.accent[k], b.accent[k], f);
  }
  out.desat = lerp(a.desat, b.desat, f);
  out.vig = lerp(a.vig, b.vig, f);
  out.bloom = lerp(a.bloom, b.bloom, f);
  out.rot = lerp(a.rot, b.rot, f);
  return out;
}

// ── transitions (index = the dimension being left) ──
export interface TransitionStyle {
  dur: number; // forward, seconds of cinematic time
  rev: number; // reverse
  /** Position on the timeline of peak speed / the threshold. */
  uc: number;
  /** Absolute z of the threshold plane, or null = a fraction of the path. */
  planeZ: number | null;
  zFrac: number;
  pa: number; // ease-in power
  recoil: number; // the "inhale": camera pulls back before the plunge
  warp: number;
  fov: number;
  twist: number;
  flash: number;
  flashCol: [number, number, number];
  roll: number;
  streak: number; // hyperspace streak intensity (0 = none)
  streakCol: [number, number, number];
  worldAt: number; // timeline position where the atmosphere starts to change
}
export const TRANSITIONS: TransitionStyle[] = [
  // 0 → 1: the portal. A violent, golden crossing into a cool cosmos.
  {
    dur: 3.2, rev: 2.8, uc: 0.47, planeZ: 0, zFrac: 0.5, pa: 2.3, recoil: 0.55,
    warp: 0.95, fov: 27, twist: 1.1, flash: 0.14, flashCol: [1.0, 0.6, 0.26], roll: 1, streak: 0,
    streakCol: [1, 0.6, 0.25], worldAt: 0.47,
  },
  // 1 → 2: the thread. Fragments of the sigil fall into a sigil of light; the camera is drawn along it.
  {
    dur: 4.6, rev: 4.0, uc: 0.42, planeZ: null, zFrac: 0.5, pa: 2.3, recoil: 0.9,
    warp: 1.0, fov: 22, twist: 0.8, flash: 0.12, flashCol: [0.85, 0.5, 1.0], roll: -1, streak: 1,
    streakCol: [1.0, 0.72, 0.4], worldAt: 0.3,
  },
  // 2 → 3: the descent. A cool, counter-rotating dive into the archive.
  {
    dur: 4.6, rev: 4.0, uc: 0.42, planeZ: null, zFrac: 0.5, pa: 2.3, recoil: 0.9,
    warp: 0.9, fov: 20, twist: -0.95, flash: 0.1, flashCol: [0.4, 1.0, 0.9], roll: 1, streak: 1,
    streakCol: [0.5, 0.95, 0.9], worldAt: 0.3,
  },
];
