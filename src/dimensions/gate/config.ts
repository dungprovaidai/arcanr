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
export type MandalaEl = RingEl | PolyEl | TickEl | RuneEl;

export interface LayerCfg {
  id: string;
  z: number;
  spin: number; // rad / s
  phase: number;
  innerMask: number;
  els: MandalaEl[];
}

const HP = Math.PI / 2;

export const LAYERS: LayerCfg[] = [
  {
    id: "core",
    z: 0.1,
    spin: 0.1,
    phase: 0.3,
    innerMask: 0,
    els: [
      { type: "ring", r: 0.47, w: 0.0042, t0: 3.0, t1: 4.3, i: 1.5 },
      { type: "ring", r: 0.452, w: 0.0016, t0: 3.5, t1: 4.8, i: 1.0 },
      { type: "ticks", r0: 0.486, r1: 0.505, t0: 4.2, t1: 5.5, count: 96, w: 0.0013, major: 8, i: 1.2 },
      { type: "ring", r: 0.522, w: 0.0013, t0: 4.8, t1: 5.9, dash: 72, dashFill: 0.55, i: 1.1 },
    ],
  },
  {
    id: "geometry",
    z: 0.25,
    spin: -0.055,
    phase: 1.2,
    innerMask: 0.47,
    els: [
      { type: "poly", R: 0.665, w: 0.0032, t0: 4.6, t1: 6.2, n: 4, step: 1, rot: HP, i: 1.4 },
      { type: "poly", R: 0.665, w: 0.0032, t0: 5.4, t1: 7.0, n: 4, step: 1, rot: Math.PI / 4 + HP, i: 1.4 },
      { type: "ring", r: 0.665, w: 0.0022, t0: 5.9, t1: 7.0, i: 1.2 },
    ],
  },
  {
    id: "sigil",
    z: 0.4,
    spin: 0.032,
    phase: 2.1,
    innerMask: 0.47,
    els: [
      { type: "poly", R: 0.8, w: 0.0028, t0: 6.2, t1: 7.7, n: 3, step: 1, rot: HP, i: 1.4 },
      { type: "poly", R: 0.8, w: 0.0028, t0: 6.9, t1: 8.4, n: 3, step: 1, rot: -HP, i: 1.4 },
      { type: "ring", r: 0.7, w: 0.002, t0: 6.6, t1: 7.6, i: 1.1 },
      { type: "ring", r: 0.765, w: 0.002, t0: 6.9, t1: 7.9, i: 1.1 },
      { type: "runes", r0: 0.712, r1: 0.753, t0: 7.0, t1: 9.0, count: 72, seed: 3, style: 0, i: 1.15 },
    ],
  },
  {
    id: "runes",
    z: 0.55,
    spin: -0.018,
    phase: 0.7,
    innerMask: 0.47,
    els: [
      { type: "ring", r: 0.8, w: 0.0028, t0: 7.6, t1: 8.6, i: 1.4 },
      { type: "ring", r: 0.9, w: 0.0028, t0: 8.0, t1: 9.0, i: 1.4 },
      { type: "ring", r: 0.975, w: 0.0016, t0: 9.2, t1: 10.2, i: 1.2 },
      { type: "ring", r: 0.995, w: 0.0032, t0: 9.5, t1: 10.6, i: 1.5 },
      { type: "runes", r0: 0.815, r1: 0.885, t0: 7.8, t1: 10.0, count: 64, seed: 7, style: 0, i: 1.3 },
      { type: "runes", r0: 0.906, r1: 0.969, t0: 8.8, t1: 10.6, count: 12, seed: 2, style: 1, i: 1.45 },
      { type: "ticks", r0: 0.979, r1: 0.991, t0: 9.8, t1: 10.8, count: 180, w: 0.0011, major: 5, i: 1.1 },
    ],
  },
];

/** Opening-sequence beats (drawing-clock seconds). */
export const BEATS = {
  sparkIn: 0.7,
  sparkTravel: 1.9,
  circleStart: 3.0,
  circleEnd: 10.8,
  portalStart: 10.2,
  portalEnd: 12.8,
  total: 13.2,
};

export function elementTimes(el: MandalaEl): [number, number] {
  return [el.t0, el.t1];
}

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
