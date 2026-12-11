import {
  APPROACH_END_Z, ARRIVE_Z, CAM_START, D1_DEPTH, DIMS, S, TRANSITIONS, clamp01, lerp, newPaletteOut, newPose, paletteAt,
} from "../dimensions/layout";
import type { ExperienceState, JourneyPhase } from "./types";

/** Smooth bump centred on c with half-width w. */
const bump = (p: number, c: number, w: number) => S(1 - Math.abs(p - c) / w);

/**
 * Everything that tunes the feel of the journey. Per-dimension rails and per-transition styles live
 * in dimensions/layout.ts. Distances are virtual "scroll pixels" (normalised wheel / touch / key deltas).
 */
export const JOURNEY = {
  /** After the camera reaches the activation threshold it holds its breath for this long (s) before the cinematic fires. */
  commitSec: 0.34,
  /** Backward scroll (px) required to leave a dimension again. */
  reversePx: 300,
  /** A gesture must pause this long (ms) before it can start something new. */
  quietMs: 150,
  camStart: CAM_START,
  approachEndZ: APPROACH_END_Z,
  arriveZ: ARRIVE_Z,
  exploreDepth: D1_DEPTH,
};

export { CAM_START };

export interface DirectorOptions {
  reduced: boolean;
  onPhase?: (p: JourneyPhase, from: JourneyPhase) => void;
  /** The resting dimension changed (arrival, or a completed reverse). */
  onDimension?: (to: number, from: number) => void;
  /** Make sure a dimension's resources exist (synchronously, last resort). */
  ensure?: (dim: number) => void;
}

export interface ScrollDirector {
  /** Feed a normalised scroll delta in px (positive = forward / down). */
  push(deltaPx: number): void;
  /**
   * `dt` is the simulation step; `cdt` the cinematic (wall-clock) step. Transitions advance with `cdt`, so
   * their length never depends on frame rate; springs use a closed form that is exact for any step.
   */
  update(dt: number, cdt: number): void;
  enable(): void;
  seekRail(e: number): void;
  debugCross(from: number, u: number | null): void;
  debugJump(dim: number, rail: number): void;
  kill(): void;
}

/**
 * The journey state machine, for any number of dimensions:
 *
 *   rail ──(camera ≥ activation)──▶ commit (anticipation peak) ──▶ crossing ──▶ arrival ──▶ rail …
 *    ▲                                                                                       │
 *    └────────────────── reverse ◀──(deliberate back-scroll at the start of a rail)──────────┘
 *
 *  - Input is virtual (wheel / touch / keys are intercepted, native scroll is off).
 *  - Rails are driven by the user through critically damped springs. A transition fires from the
 *    camera's *actual* position on its rail — never from accumulated scroll alone.
 *  - Crossing and reverse are time-driven and read the same pure function of one parameter `u`, so
 *    forward and reverse always retrace identical frames; input is swallowed while they run.
 *  - After a transition the gate stays closed until the previous gesture (and its inertia tail) stopped.
 */
export function createScrollDirector(state: ExperienceState, overlay: HTMLElement, opts: DirectorOptions): ScrollDirector {
  const J = JOURNEY;
  const hint = Array.from(overlay.querySelectorAll<HTMLElement>("[data-hint-wrap]"));
  const reduced = opts.reduced;
  const m = reduced ? 0.14 : 1;
  const last = DIMS.length - 1;
  const pal = newPaletteOut();

  let phase: JourneyPhase = "approach";
  let dim = 0;
  let enabled = false;
  let lastEvt = -1e9;
  let gateLocked = true;
  let pending = 0;
  let idle = 0;

  const rails = DIMS.map(() => 0);
  const railT = DIMS.map(() => 0);
  const railV = DIMS.map(() => 0);
  const aStart = DIMS.map((d) => d.activation);
  state.rails = rails;
  let armedExit = true;
  let commitT = -1;
  let reverseAcc = 0;
  let reverseArmed = false;
  let reverseIdle = 0;

  // transition
  let from = 0;
  let t = 0;
  let u = 0;
  let v0 = 0;
  let manualU: number | null = null;
  let hintAlpha = 0;
  const p0 = newPose();
  const p1 = newPose();
  const pr = newPose();

  const durOf = (f: number, rev: boolean) => {
    const T = TRANSITIONS[f];
    return (rev ? T.rev : T.dur) * (reduced ? 0.55 : 1);
  };

  const tensionOf = (d: number, r: number) => {
    if (d >= last) return 0;
    const def = DIMS[d];
    return clamp01((r - def.anticipation) / (def.activation - def.anticipation));
  };

  /** Critically damped spring, closed form: exact for any step size. */
  const spring = (i: number, h: number) => {
    const w = DIMS[i].omega;
    const x = rails[i] - railT[i];
    const tmp = (railV[i] + w * x) * h;
    const ex = Math.exp(-w * h);
    rails[i] = railT[i] + (x + tmp) * ex;
    railV[i] = (railV[i] - w * tmp) * ex;
  };

  const setPhase = (p: JourneyPhase) => {
    if (p === phase) return;
    const prev = phase;
    phase = p;
    state.phase = p;
    opts.onPhase?.(p, prev);
  };
  const isRest = () => (phase as string) === "approach" || (phase as string) === "arrival";
  const restPhase = (): JourneyPhase => (dim === 0 ? "approach" : "arrival");
  const lockGate = () => {
    gateLocked = true;
    pending = 0;
  };

  /** Camera path of a transition: slow start, peak speed at the threshold, long deceleration, C1 at the threshold. */
  const crossZ = (uu: number) => {
    const T = TRANSITIONS[from];
    const uc = T.uc;
    const zS = p0.z;
    const zE = p1.z;
    const zP = T.planeZ ?? zS + (zE - zS) * T.zFrac;
    const pb = (T.pa * (zP - zS) * (1 - uc)) / (uc * (zE - zP));
    let z = uu <= uc ? zS + (zP - zS) * Math.pow(uu / uc, T.pa) : zP + (zE - zP) * (1 - Math.pow(1 - (uu - uc) / (1 - uc), pb));
    // carry the rail velocity into the crossing, fading out so arrival is exact
    const tau = 0.35;
    z += v0 * tau * (1 - Math.exp(-(uu * durOf(from, false)) / tau)) * (1 - S(uu * 2));
    // the "inhale": a brief pull-back that coils the camera before the plunge
    z += T.recoil * m * Math.pow(Math.sin(Math.PI * clamp01(uu / 0.2)), 2);
    return z;
  };

  const beginTransition = (f: number, startRail: number) => {
    from = f;
    DIMS[f].pose(startRail, p0);
    DIMS[f + 1].pose(0, p1);
    state.transFrom = f;
    state.transTo = f + 1;
  };

  const startCrossing = () => {
    aStart[dim] = rails[dim];
    const e = rails[dim];
    DIMS[dim].pose(Math.min(1, e + 0.01), pr);
    DIMS[dim].pose(e, p0);
    v0 = Math.max(-3, Math.min(0, ((pr.z - p0.z) / 0.01) * railV[dim]));
    beginTransition(dim, e);
    commitT = -1;
    t = 0;
    u = 0;
    pending = 0;
    setPhase("crossing");
  };

  const startReverse = () => {
    const f = dim - 1;
    v0 = 0;
    beginTransition(f, aStart[f]);
    t = durOf(f, true);
    pending = 0;
    reverseAcc = 0;
    setPhase("reverse");
  };

  /** Writes every visual parameter as a pure function of (dim, rails, phase, from, u, commit). */
  const evaluate = () => {
    const s = state;
    const inX = phase === "crossing" || phase === "reverse";
    const F = inX ? from : dim;
    const T = TRANSITIONS[Math.min(F, TRANSITIONS.length - 1)];
    const uc = T.uc;
    const uu = inX ? u : 0;

    // anticipation: from the rail, plus the held breath of the commit; fades into the crossing
    let ten = tensionOf(F, inX ? 1 : rails[F]);
    if (!inX && commitT >= 0) ten = Math.max(ten, S(commitT / J.commitSec));
    if (inX) ten *= 1 - S(uu / 0.25);

    s.dim = dim;
    s.src = F;
    s.cross = uu;
    s.tension = ten;
    s.approach = rails[0];
    s.explore = rails[1];

    // camera pose
    if (!inX) {
      DIMS[dim].pose(rails[dim], pr);
      s.camX = pr.x; s.camY = pr.y; s.camZ = pr.z;
      s.lookX = pr.rx; s.lookY = pr.ry; s.lookZ = pr.rz;
      s.parallax = pr.par;
    } else {
      const lp = S((uu - 0.08) / 0.84);
      s.camX = lerp(p0.x, p1.x, lp);
      s.camY = lerp(p0.y, p1.y, lp);
      s.camZ = reduced ? (uu < 0.5 ? p0.z : p1.z) : crossZ(uu);
      s.lookX = lerp(p0.rx, p1.rx, lp);
      s.lookY = lerp(p0.ry, p1.ry, lp);
      s.lookZ = lerp(p0.rz, p1.rz, lp);
      s.parallax = lerp(p0.par, p1.par, lp);
    }

    // atmosphere
    s.world = inX ? F + S((uu - T.worldAt) / 0.45) : dim;
    paletteAt(s.world, pal);

    // the gate (only visible from dimension 0, and during the first transition)
    const gateSrc = F === 0;
    s.spinAngle = 4 * (gateSrc && !inX ? rails[0] : aStart[0]) + (gateSrc ? (inX ? 3.6 * S(uu / 0.55) + 0.9 * uu : 0) : 4.5);
    s.expand = gateSrc ? 1 + 0.05 * ten + 0.36 * S((uu - 0.04) / 0.46) : 1.36;
    s.energy = 1 + 0.14 * ten + 0.12 * bump(uu, 0.3, 0.28);
    s.bloom = pal.bloom + (gateSrc ? 0.1 * ten : 0.04 * ten) + 0.16 * bump(uu, uc - 0.02, 0.26) * (reduced ? 0.3 : 1);

    // spatial distortion / cinematography
    s.warp = m * T.warp * S((uu - (uc - 0.3)) / 0.3) * (1 - S((uu - (uc + 0.03)) / 0.3));
    s.flash = m * T.flash * bump(uu, uc, 0.07);
    s.fovKick = m * (-1.6 * ten + T.fov * S((uu - (uc - 0.37)) / 0.4) * (1 - S((uu - (uc + 0.03)) / 0.42)));
    s.roll = m * T.roll * (0.07 * S(uu / 0.4) - 0.07 * S((uu - 0.4) / 0.5) + 0.02 * ten);
    s.twist = m * T.twist * bump(uu, uc + 0.1, 0.22);
    const rr = clamp01((uu - (uc - 0.02)) / (0.95 - (uc - 0.02)));
    s.ripple = rr * 1.25;
    s.rippleAmp = m * 0.9 * S((uu - (uc - 0.03)) / 0.03) * Math.pow(1 - rr, 1.4);
    s.streak = m * T.streak * S((uu - 0.05) / 0.2) * (1 - S((uu - (uc + 0.22)) / 0.3));
    s.streakCol = T.streakCol;
    s.flashCol = T.flashCol;
    const arriveBase = F > 0 ? 1 : 0;
    s.arrive = inX ? lerp(arriveBase, 1, S((uu - 0.72) / 0.28)) : arriveBase;
    s.fade = reduced ? 1 - S(Math.abs(uu - 0.5) / 0.22) : 0;
    s.progress = inX ? F + uu : dim + rails[dim];

    // scroll cue: the opening hands over to it, later dimensions offer it after a quiet moment
    const target =
      !inX && enabled && commitT < 0
        ? dim === 0
          ? s.hint * (1 - S(rails[0] / 0.05))
          : S((idle - 3.5) / 1.2) * (1 - S(rails[dim] / 0.03))
        : 0;
    hintAlpha += (target - hintAlpha) * 0.12;
    for (const el of hint) el.style.opacity = hintAlpha.toFixed(3);
  };

  evaluate();

  return {
    push(dy: number) {
      const now = performance.now();
      const gap = now - lastEvt;
      lastEvt = now;
      idle = 0;
      if (!enabled || phase === "crossing" || phase === "reverse" || commitT >= 0) return; // swallowed
      if (gateLocked) {
        if (gap < J.quietMs) return; // still the tail of an earlier gesture
        gateLocked = false;
      }
      // a single event can never move more than ~one wheel notch
      pending += Math.max(-140, Math.min(140, dy));
    },

    enable() {
      enabled = true;
      lockGate();
    },

    seekRail(e: number) {
      if (phase === "crossing" || phase === "reverse" || commitT >= 0) return;
      railT[dim] = clamp01(Math.min(e, DIMS[dim].railMax));
      reverseAcc = 0;
      idle = 0;
    },

    update(dt: number, cdt: number) {
      const now = performance.now();
      if (phase === "crossing") {
        if (manualU !== null) u = manualU;
        else {
          t += cdt;
          u = Math.min(1, t / durOf(from, false));
          if (u >= 1) {
            const prev = dim;
            dim = from + 1;
            rails[dim] = railT[dim] = railV[dim] = 0;
            state.arrivedTime = 0;
            idle = 0;
            reverseArmed = false;
            reverseIdle = 0;
            reverseAcc = 0;
            armedExit = true;
            lockGate();
            u = 0;
            setPhase(restPhase());
            opts.onDimension?.(dim, prev);
          }
        }
      } else if (phase === "reverse") {
        if (manualU !== null) u = manualU;
        else {
          t -= cdt;
          u = Math.max(0, t / durOf(from, true));
          if (u <= 0) {
            const prev = dim;
            dim = from;
            rails[dim] = aStart[dim];
            railV[dim] = 0;
            railT[dim] = aStart[dim] * 0.6; // the camera eases gently back from the threshold
            armedExit = false;
            state.arrivedTime = 0;
            idle = 0;
            u = 0;
            lockGate();
            setPhase(restPhase());
            opts.onDimension?.(dim, prev);
          }
        }
      } else {
        const def = DIMS[dim];
        state.arrivedTime += cdt;
        idle += cdt;

        if (commitT >= 0) {
          // anticipation peak: the camera brakes and the world holds its breath
          commitT += cdt;
          railT[dim] = rails[dim];
          railV[dim] *= Math.exp(-cdt * 10);
          if (commitT >= J.commitSec) startCrossing();
        } else if (pending !== 0) {
          const d = pending;
          pending = 0;
          if (d > 0 || railT[dim] > 0) {
            railT[dim] = clamp01(Math.min(def.railMax, railT[dim] + d / def.railPx));
            reverseAcc = 0;
          } else if (dim > 0 && reverseArmed) {
            // already at the entrance: only a sustained, fresh backward gesture leaves the dimension
            reverseAcc += -d;
            reverseIdle = 0;
            if (reverseAcc >= J.reversePx) startReverse();
          }
        }

        if (isRest()) {
          reverseIdle += cdt;
          if (reverseIdle > 0.6) reverseAcc = Math.max(0, reverseAcc - cdt * 400);
          // the gesture that brought us back to the entrance must have paused before a reverse can begin
          if (!reverseArmed && railT[dim] <= 0 && rails[dim] < 0.02 && now - lastEvt > J.quietMs) reverseArmed = true;
          if (railT[dim] > 0.001) reverseArmed = false;
          spring(dim, cdt);
          rails[dim] = clamp01(rails[dim]);
          if (!armedExit && rails[dim] < def.activation - 0.02) armedExit = true;
          // activation is decided by where the camera *is*, not by how far the user has scrolled
          if (dim < last && enabled && armedExit && commitT < 0 && rails[dim] >= def.activation && phase === restPhase()) {
            opts.ensure?.(dim + 1);
            commitT = 0;
            pending = 0;
          }
        }
      }
      void dt;
      evaluate();
    },

    debugCross(f: number, x: number | null) {
      manualU = x;
      if (x !== null) {
        if (phase !== "crossing") {
          dim = f;
          opts.ensure?.(f + 1);
          rails[f] = aStart[f] = DIMS[f].activation;
          v0 = 0;
          beginTransition(f, aStart[f]);
          setPhase("crossing");
        }
        u = x;
      }
    },

    debugJump(d: number, r: number) {
      manualU = null;
      commitT = -1;
      opts.ensure?.(d);
      dim = d;
      for (let i = 0; i < d; i++) rails[i] = railT[i] = aStart[i] = DIMS[i].activation;
      rails[d] = railT[d] = r;
      railV[d] = 0;
      u = 0;
      state.arrivedTime = 10;
      armedExit = false;
      setPhase(restPhase());
      lockGate();
      opts.onDimension?.(d, d);
    },

    kill() {},
  };
}
