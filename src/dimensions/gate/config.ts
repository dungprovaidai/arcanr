/**
 * Declarative description of the sigil. All times are in "drawing clock"
 * seconds; all radii are in layer units (1.0 = outermost ring).
 * The shader and the spark emitter both read this, so the glowing head of the
 * drawing always agrees with what is being scribed.
 */

export const GATE_SCALE = 3.4; // world units per layer unit
export const PORTAL_RADIUS = 0.47; // layer units

export interface RingEl {
  type: "ring";
  r: number;
  w: number;
  t0: number;
  t1: number;
  dash?: number;
  dashFill?: number;
  i?: number;
  flow?: number;
}
export interface PolyEl {
  type: "poly";
  R: number;
  w: number;
  t0: number;
  t1: number;
  n: number;
  step: number;
  rot: number;
  i?: number;
}
export interface TickEl {
  type: "ticks";
  r0: number;
  r1: number;
  t0: number;
  t1: number;
  count: number;
  w: number;
  major: number;
  i?: number;
}
export interface RuneEl {
  type: "runes";
  r0: number;
  r1: number;
  t0: number;
  t1: number;
  count: number;
  seed: number;
  style: 0 | 1;
  i?: number;
}
/** A chain of n circles of radius rc whose centres sit on a ring of radius Rc. */
export interface RosetteEl {
  type: "rosette";
  Rc: number;
  rc: number;
  w: number;
  t0: number;
  t1: number;
  n: number;
  rot: number;
  i?: number;
}
export type MandalaEl = RingEl | PolyEl | TickEl | RuneEl | RosetteEl;

export interface LayerCfg {
  id: string;
  z: number; // world units in front of the portal plane
  spin: number; // rad / s
  scrollK: number; // coupling to scroll-driven rotation (signed)
  phase: number;
  innerMask: number;
  els: MandalaEl[];
}

const HP = Math.PI / 2;

export const LAYERS: LayerCfg[] = [
  {
    id: "core",
    z: 0.05,
    spin: 0.13,
    scrollK: 1.0,
    phase: 0.3,
    innerMask: 0,
    els: [
      { type: "ring", r: 0.47, w: 0.0044, t0: 1.0, t1: 1.8, i: 1.6 },
      { type: "ring", r: 0.452, w: 0.0016, t0: 1.55, t1: 2.3, i: 1.0 },
      { type: "ticks", r0: 0.486, r1: 0.505, t0: 1.9, t1: 2.8, count: 96, w: 0.0013, major: 8, i: 1.2 },
      { type: "ring", r: 0.522, w: 0.0013, t0: 2.2, t1: 3.0, dash: 72, dashFill: 0.55, i: 1.1 },
    ],
  },
  {
    id: "petals",
    z: 0.5,
    spin: -0.085,
    scrollK: -0.7,
    phase: 0.9,
    innerMask: 0.47,
    els: [
      { type: "rosette", Rc: 0.63, rc: 0.16, w: 0.0022, t0: 2.0, t1: 3.5, n: 12, rot: HP, i: 1.25 },
      { type: "ring", r: 0.6, w: 0.0014, t0: 2.6, t1: 3.3, i: 0.9 },
    ],
  },
  {
    id: "geometry",
    z: 1.05,
    spin: 0.055,
    scrollK: 0.5,
    phase: 1.2,
    innerMask: 0.47,
    els: [
      { type: "poly", R: 0.665, w: 0.0032, t0: 2.2, t1: 3.2, n: 4, step: 1, rot: HP, i: 1.4 },
      { type: "poly", R: 0.665, w: 0.0032, t0: 2.6, t1: 3.6, n: 4, step: 1, rot: Math.PI / 4 + HP, i: 1.4 },
      { type: "poly", R: 0.74, w: 0.0018, t0: 3.0, t1: 4.0, n: 8, step: 3, rot: HP, i: 1.0 },
      { type: "ring", r: 0.665, w: 0.0022, t0: 3.0, t1: 3.7, i: 1.2 },
    ],
  },
  {
    id: "sigil",
    z: 1.7,
    spin: -0.038,
    scrollK: -0.4,
    phase: 2.1,
    innerMask: 0.47,
    els: [
      { type: "poly", R: 0.8, w: 0.0028, t0: 2.8, t1: 3.8, n: 3, step: 1, rot: HP, i: 1.4 },
      { type: "poly", R: 0.8, w: 0.0028, t0: 3.1, t1: 4.1, n: 3, step: 1, rot: -HP, i: 1.4 },
      { type: "ring", r: 0.7, w: 0.002, t0: 3.0, t1: 3.7, i: 1.1 },
      { type: "ring", r: 0.765, w: 0.002, t0: 3.2, t1: 3.9, i: 1.1 },
      { type: "runes", r0: 0.712, r1: 0.753, t0: 3.2, t1: 4.2, count: 72, seed: 3, style: 0, i: 1.2 },
      { type: "ticks", r0: 0.772, r1: 0.784, t0: 3.5, t1: 4.2, count: 144, w: 0.0009, major: 6, i: 0.9 },
    ],
  },
  {
    id: "runes",
    z: 2.5,
    spin: 0.024,
    scrollK: 0.28,
    phase: 0.7,
    innerMask: 0.47,
    els: [
      { type: "ring", r: 0.8, w: 0.0028, t0: 3.0, t1: 3.7, i: 1.4 },
      { type: "ring", r: 0.9, w: 0.0028, t0: 3.2, t1: 3.9, i: 1.4 },
      { type: "ring", r: 0.975, w: 0.0016, t0: 3.5, t1: 4.1, i: 1.2 },
      { type: "ring", r: 0.995, w: 0.0032, t0: 3.6, t1: 4.2, i: 1.5 },
      { type: "runes", r0: 0.815, r1: 0.885, t0: 3.3, t1: 4.2, count: 64, seed: 7, style: 0, i: 1.35 },
      { type: "runes", r0: 0.906, r1: 0.969, t0: 3.5, t1: 4.2, count: 12, seed: 2, style: 1, i: 1.5 },
      { type: "ticks", r0: 0.979, r1: 0.991, t0: 3.7, t1: 4.2, count: 180, w: 0.0011, major: 5, i: 1.1 },
    ],
  },
];

/** Opening-sequence beats (drawing-clock seconds). ≈5.7 s at natural speed. */
export const BEATS = {
  sparkIn: 0.08,
  sparkTravelFrom: 0.5,
  circleStart: 1.0,
  splitAt: 1.8, // the first ring closes: the spark divides into tracers
  circleEnd: 4.2,
  gatherStart: 3.3,
  portalStart: 4.3,
  portalEnd: 5.55,
  total: 5.7,
};

/**
 * A designed rune alphabet (angular, Futhark-inspired). Each glyph is a list of
 * strokes on a 3 x 5 lattice, x in [-1,1], y in [-2,2], in pen order.
 */
type Seg = [number, number, number, number];
export const RUNES: Seg[][] = [
  [[0, -2, 0, 2], [0, 1, 1, 2], [0, 0, 1, 1]], // fehu
  [[-1, -2, -1, 2], [-1, 2, 1, 0.6], [1, 0.6, 1, -2]], // uruz
  [[0, -2, 0, 2], [0, 1.3, 1, 0], [1, 0, 0, -1.3]], // thurisaz
  [[0, -2, 0, 2], [0, 2, 1, 1], [0, 0.8, 1, -0.2]], // ansuz
  [[0, -2, 0, 2], [0, 2, 1, 1], [1, 1, 0, 0], [0, 0, 1, -2]], // raidho
  [[1, 1.6, -1, 0], [-1, 0, 1, -1.6]], // kenaz
  [[-1, 2, 1, -2], [-1, -2, 1, 2]], // gebo
  [[0, -2, 0, 2], [0, 2, 1, 1], [1, 1, 0, 0]], // wunjo
  [[-1, -2, -1, 2], [1, -2, 1, 2], [-1, 0.7, 1, -0.7]], // hagalaz
  [[0, -2, 0, 2], [-1, -0.7, 1, 0.9]], // nauthiz
  [[0, -2, 0, 2], [-1, 0.2, 0, 1.2], [0, -1.2, 1, -0.2]], // jera
  [[0, -2, 0, 2], [0, 2, 1, 1.1], [0, -2, -1, -1.1]], // eihwaz
  [[0, -2, 0, 0.2], [0, 0.2, -1, 2], [0, 0.2, 1, 2]], // algiz
  [[0.9, 2, -0.9, 0.7], [-0.9, 0.7, 0.9, -0.7], [0.9, -0.7, -0.9, -2]], // sowilo
  [[0, -2, 0, 2], [-1, 0.6, 0, 2], [0, 2, 1, 0.6]], // tiwaz
  [[0, -2, 0, 2], [0, 2, 1, 1], [1, 1, 0, 0], [0, 0, 1, -1], [1, -1, 0, -2]], // berkano
  [[-1, -2, -1, 2], [1, -2, 1, 2], [-1, 2, 0, 0.4], [0, 0.4, 1, 2]], // ehwaz
  [[-1, -2, -1, 2], [1, -2, 1, 2], [-1, 2, 1, -2], [1, 2, -1, -2]], // dagaz
  [[0, 2, 1, 0.5], [1, 0.5, 0, -1], [0, -1, -1, 0.5], [-1, 0.5, 0, 2], [0, -1, -1, -2], [0, -1, 1, -2]], // othala
  [[0, 2, 1, 0], [1, 0, 0, -2], [0, -2, -1, 0], [-1, 0, 0, 2]], // ingwaz
];

/** Position of the drawing head for an element in layer-local coordinates. */
export function headLocal(el: MandalaEl, pr: number): [number, number] {
  switch (el.type) {
    case "ring": {
      const a = Math.PI / 2 - pr * Math.PI * 2;
      return [el.r * Math.cos(a), el.r * Math.sin(a)];
    }
    case "ticks":
    case "runes": {
      const rm = (el.r0 + el.r1) * 0.5;
      const a = Math.PI / 2 - pr * Math.PI * 2;
      return [rm * Math.cos(a), rm * Math.sin(a)];
    }
    case "rosette": {
      const k = Math.min(Math.floor(pr * el.n), el.n - 1);
      const e = pr * el.n - k;
      const a = el.rot - (Math.PI * 2 * k) / el.n;
      const cx = el.Rc * Math.cos(a);
      const cy = el.Rc * Math.sin(a);
      const ph = a - e * Math.PI * 2;
      return [cx + el.rc * Math.cos(ph), cy + el.rc * Math.sin(ph)];
    }
    case "poly": {
      const k = Math.min(Math.floor(pr * el.n), el.n - 1);
      const e = pr * el.n - k;
      const v = (kk: number): [number, number] => {
        const a = el.rot + (Math.PI * 2 * kk * el.step) / el.n;
        return [el.R * Math.cos(a), el.R * Math.sin(a)];
      };
      const a = v(k);
      const b = v(k + 1);
      return [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e];
    }
  }
}

/** Outer radius that a layer's shader can ever touch (for tight geometry). */
export function layerOuterRadius(cfg: LayerCfg): number {
  let m = 0.5;
  for (const e of cfg.els) {
    switch (e.type) {
      case "ring": m = Math.max(m, e.r + 0.06); break;
      case "poly": m = Math.max(m, e.R + 0.06); break;
      case "ticks":
      case "runes": m = Math.max(m, e.r1 + 0.04); break;
      case "rosette": m = Math.max(m, e.Rc + e.rc + 0.06); break;
    }
  }
  return Math.min(m, 1.08);
}
