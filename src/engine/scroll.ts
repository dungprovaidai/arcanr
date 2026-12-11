import type { ExperienceState, JourneyPhase } from "./types";

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const S = (t: number) => {
  t = clamp01(t);
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Smooth bump centred on c with half-width w. */
const bump = (p: number, c: number, w: number) => S(1 - Math.abs(p - c) / w);

/**
 * Everything that tunes the feel of the journey, in one place.
 * Distances are in virtual "scroll pixels" (normalised wheel / touch / key deltas).
 */
export const JOURNEY = {
  /** Scroll distance of the whole approach phase (1.0 = portal reached). */
  approachPx: 1250,
  /** Fraction of the approach after which the crossing starts by itself. */
  activation: 0.15,
  /** Seconds of the cinematic crossing (forward). */
  crossDuration: 3.2,
  /** Seconds of the deliberate reverse crossing. */
  reverseDuration: 2.8,
  /** Position on the crossing timeline where the camera passes the portal plane. */
  crossPoint: 0.47,
  camStart: 13.4,
  /** Camera z the approach would reach at progress 1. */
  approachEndZ: 3.0,
  /** Camera z inside the new dimension once arrived. */
  arriveZ: -11.5,
  /** How far the user can drift into the dimension after arrival. */
  exploreDepth: 4.4,
  explorePx: 1700,
  /** Backward scroll (px) required to leave the dimension again. */
  reversePx: 300,
  /** A gesture must pause this long (ms) before it can start something new. */
  quietMs: 150,
};

export const CAM_START = JOURNEY.camStart;

export interface ScrollDirector {
  /** Feed a normalised scroll delta in px (positive = forward / down). */
  push(deltaPx: number): void;
  update(dt: number): void;
  /** Open the gate for input (called when the opening sequence has finished). */
  enable(): void;
  /** Debug: freeze the crossing at `u`, or release with null. */
  debugCross(u: number | null): void;
  debugGo(phase: JourneyPhase): void;
  kill(): void;
}

/**
 * The journey state machine.
 *
 *   approach ──(≥ activation)──▶ crossing ──(done)──▶ arrival ──(deliberate back-scroll)──▶ reverse ──▶ approach
 *
 *  - Input is virtual (wheel / touch / keys are intercepted, native scroll is off). That removes every
 *    conflict between browser scrolling, trackpad inertia and the cinematic animation.
 *  - approach / explore are spring-smoothed and driven by the user.
 *  - crossing / reverse are time-driven. Both read the same *pure function of one parameter `u`*,
 *    so forward and reverse always retrace identical frames; input is swallowed while they run.
 *  - after a transition the gate stays closed until the previous gesture (and its inertia tail)
 *    has fully stopped, so momentum can never skip or re-trigger anything.
 */
export function createScrollDirector(
  state: ExperienceState,
  overlay: HTMLElement,
  opts: { reduced: boolean; onPhase?: (p: JourneyPhase, from: JourneyPhase) => void },
): ScrollDirector {
  const J = JOURNEY;
  const hint = Array.from(overlay.querySelectorAll<HTMLElement>("[data-hint-wrap]"));
  const reduced = opts.reduced;
  const m = reduced ? 0.14 : 1; // motion scale for everything that moves the viewer
  const crossDur = reduced ? 1.7 : J.crossDuration;
  const reverseDur = reduced ? 1.5 : J.reverseDuration;
  const uc = J.crossPoint;

  let phase: JourneyPhase = "approach";
  let enabled = false;
  let lastEvt = -1e9;
  let gateLocked = true;
  let pending = 0;

  // approach spring
  let aT = 0;
  let a = 0;
  let av = 0;
  const omegaA = 7;
  // explore spring
  let eT = 0;
  let e = 0;
  let ev = 0;
  const omegaE = 4.2;
  let reverseAcc = 0;
  let reverseArmed = false;
  let reverseIdle = 0;

  // crossing
  let t = 0;
  let u = 0;
  let zStart = J.camStart;
  let aStart = 0;
  let v0 = 0;
  let manualU: number | null = null;
  let hintAlpha = 0;

  const approachZ = (x: number) => J.camStart + (J.approachEndZ - J.camStart) * x;

  /**
   * Camera path over the crossing timeline. Slow start, peak speed exactly at the portal
   * plane, long deceleration. C1-continuous at the portal (ease-in power + matched ease-out power).
   */
  const crossZ = (uu: number) => {
    const pa = 2.3;
    const zA = J.arriveZ;
    const pb = (zStart * pa * (1 - uc)) / (uc * -zA);
    let z: number;
    if (uu <= uc) z = zStart * (1 - Math.pow(uu / uc, pa));
    else z = zA * (1 - Math.pow(1 - (uu - uc) / (1 - uc), pb));
    // carry the approach velocity into the crossing, fading out so arrival is exact
    const tau = 0.35;
    const tt = uu * crossDur;
    z += v0 * tau * (1 - Math.exp(-tt / tau)) * (1 - S(uu * 2));
    return z;
  };

  const setPhase = (p: JourneyPhase) => {
    if (p === phase) return;
    const from = phase;
    phase = p;
    state.phase = p;
    opts.onPhase?.(p, from);
  };

  const startCrossing = () => {
    aStart = a;
    zStart = approachZ(a);
    v0 = Math.max(-3, Math.min(0, (J.approachEndZ - J.camStart) * av));
    t = 0;
    u = 0;
    pending = 0;
    setPhase("crossing");
  };

  const startReverse = () => {
    t = reverseDur;
    pending = 0;
    reverseAcc = 0;
    setPhase("reverse");
  };

  const lockGate = () => {
    gateLocked = true;
    pending = 0;
  };

  /** Writes every visual parameter as a pure function of (approach, u, explore). */
  const evaluate = () => {
    const s = state;
    const inCross = phase !== "approach" || u > 0;
    const t0 = clamp01((inCross ? aStart : a) / J.activation);
    const T = inCross ? t0 * (1 - S(u / 0.25)) : t0; // anticipation tension, fades into the crossing

    s.approach = a;
    s.cross = u;
    s.explore = e;

    if (!inCross) {
      s.camZ = approachZ(a);
    } else if (reduced) {
      s.camZ = (u < 0.5 ? zStart : J.arriveZ) - J.exploreDepth * e * S((u - 0.9) / 0.1);
    } else {
      s.camZ = crossZ(u) - J.exploreDepth * e * S((u - 0.9) / 0.1);
    }

    const aa = inCross ? aStart : a;
    s.spinAngle = 4 * aa + (inCross ? 3.6 * S(u / 0.55) + 0.9 * u : 0);
    s.expand = 1 + 0.05 * T + 0.36 * S((u - 0.04) / 0.46);
    s.energy = 1 + 0.14 * T + 0.12 * bump(u, 0.3, 0.28);
    s.bloom = lerp(0.4 + 0.1 * T, 0.3, S((u - 0.7) / 0.3)) + 0.16 * bump(u, uc - 0.02, 0.26) * (reduced ? 0.3 : 1);
    s.warp = m * 0.95 * S((u - 0.17) / 0.3) * (1 - S((u - 0.5) / 0.3));
    s.flash = m * 0.14 * bump(u, uc, 0.07);
    s.fovKick = m * (-1.6 * T + 27 * S((u - 0.1) / 0.4) * (1 - S((u - 0.5) / 0.42)));
    s.roll = m * (0.07 * S(u / 0.4) - 0.07 * S((u - 0.4) / 0.5) + 0.02 * T);
    s.twist = m * 1.1 * bump(u, uc + 0.1, 0.22);
    const rr = clamp01((u - (uc - 0.02)) / (0.95 - (uc - 0.02)));
    s.ripple = rr * 1.25;
    s.rippleAmp = m * 0.9 * S((u - (uc - 0.03)) / 0.03) * Math.pow(1 - rr, 1.4);
    s.cool = S((u - uc) / 0.45);
    s.arrive = S((u - 0.72) / 0.28);
    s.fade = reduced ? 1 - S(Math.abs(u - 0.5) / 0.22) : 0;
    s.tension = T;
    s.progress = inCross ? 0.15 + 0.85 * u : a * J.activation;

    hintAlpha += ((phase === "approach" && enabled ? s.hint * (1 - S(a / 0.05)) : 0) - hintAlpha) * 0.12;
    for (const el of hint) el.style.opacity = hintAlpha.toFixed(3);
  };

  evaluate();

  return {
    push(dy: number) {
      const now = performance.now();
      const gap = now - lastEvt;
      lastEvt = now;
      if (!enabled || phase === "crossing" || phase === "reverse") return; // swallowed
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

    update(dt: number) {
      dt = Math.min(dt, 0.05);
      const now = performance.now();

      if (phase === "approach") {
        if (pending !== 0) {
          aT = clamp01(aT + pending / J.approachPx);
          pending = 0;
        }
        // critically damped spring
        for (let i = 0, n = Math.ceil(dt * 120); i < n; i++) {
          const h = dt / n;
          av += (omegaA * omegaA * (aT - a) - 2 * omegaA * av) * h;
          a += av * h;
        }
        a = clamp01(a);
        if (manualU === null && aT >= J.activation && enabled) startCrossing();
      } else if (phase === "crossing") {
        if (manualU !== null) {
          u = manualU;
        } else {
          t += dt;
          u = Math.min(1, t / crossDur);
          if (u >= 1) {
            u = 1;
            state.arrivedTime = 0;
            e = eT = 0;
            ev = 0;
            reverseArmed = false;
            reverseIdle = 0;
            lockGate();
            setPhase("arrival");
          }
        }
      } else if (phase === "arrival") {
        state.arrivedTime += dt;
        if (pending !== 0) {
          const d = pending;
          pending = 0;
          if (d > 0 || eT > 0) {
            eT = clamp01(eT + d / J.explorePx);
            reverseAcc = 0;
          } else if (reverseArmed) {
            // already at the entrance: only a sustained, fresh backward gesture leaves the dimension
            reverseAcc += -d;
            reverseIdle = 0;
            if (reverseAcc >= J.reversePx) startReverse();
          }
        }
        reverseIdle += dt;
        if (reverseIdle > 0.6) reverseAcc = Math.max(0, reverseAcc - dt * 400);
        // the gesture that brought us back to the entrance must have paused before a reverse can begin
        if (!reverseArmed && eT <= 0 && e < 0.02 && now - lastEvt > J.quietMs) reverseArmed = true;
        if (eT > 0.001) reverseArmed = false;
        for (let i = 0, n = Math.ceil(dt * 120); i < n; i++) {
          const h = dt / n;
          ev += (omegaE * omegaE * (eT - e) - 2 * omegaE * ev) * h;
          e += ev * h;
        }
        e = clamp01(e);
      } else if (manualU === null) {
        // reverse: the same curves, run backwards
        t -= dt;
        u = Math.max(0, t / reverseDur);
        if (u <= 0) {
          u = 0;
          a = aStart;
          av = 0;
          aT = aStart * 0.55; // the camera eases gently back from the portal
          e = eT = 0;
          state.arrivedTime = 0;
          lockGate();
          setPhase("approach");
        }
      }
      if (phase === "reverse") e *= Math.exp(-dt * 8);

      evaluate();
    },

    debugCross(x: number | null) {
      manualU = x;
      if (x !== null) {
        if (phase === "approach") {
          aStart = Math.max(a, J.activation * 0.95);
          zStart = approachZ(aStart);
          v0 = 0;
        }
        u = x;
        phase = "crossing";
        state.phase = "crossing";
      }
    },

    debugGo(p: JourneyPhase) {
      manualU = null;
      if (p === "arrival") {
        aStart = J.activation * 0.95;
        zStart = approachZ(aStart);
        v0 = 0;
        u = 1;
        e = eT = 0;
        state.arrivedTime = 0;
        phase = "arrival";
        state.phase = "arrival";
        lockGate();
      } else if (p === "approach") {
        u = 0;
        phase = "approach";
        state.phase = "approach";
      }
    },

    kill() {},
  };
}
