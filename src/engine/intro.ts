import gsap from "gsap";
import { BEATS } from "../dimensions/gate/config";
import type { ExperienceState } from "./types";

/**
 * The opening: black → a spark → the sigil inscribes itself → the portal ignites.
 * Driven by a single linear drawing clock; everything else is a short tween
 * layered over it. Only touches intro* fields so it never collides with scroll.
 */
export function createIntro(state: ExperienceState, onDone: () => void) {
  const tl = gsap.timeline({ defaults: { ease: "none" } });

  tl.to(state, { clock: BEATS.total, duration: BEATS.total }, 0);
  tl.to(state, { introDolly: 0, duration: BEATS.total, ease: "power2.out" }, 0);
  tl.to(state, { introGlow: 1, duration: 1.4, ease: "power1.out" }, BEATS.sparkIn);

  // completion shock-wave running through the circle
  tl.set(state, { pulse: 0, pulseAmp: 1 }, BEATS.circleEnd);
  tl.to(state, { pulse: 1.25, duration: 1.8, ease: "power1.out" }, BEATS.circleEnd);
  tl.to(state, { pulseAmp: 0, duration: 0.8, ease: "power1.in" }, BEATS.circleEnd + 1.0);
  tl.set(state, { pulse: -1 }, BEATS.circleEnd + 1.85);

  // the portal ignites
  tl.to(state, { portalOpen: 1, duration: 2.6, ease: "power3.out" }, BEATS.portalStart);
  tl.to(state, { introFlash: 0.16, duration: 0.25, ease: "power2.out" }, BEATS.portalStart);
  tl.to(state, { introFlash: 0, duration: 1.4, ease: "power2.inOut" }, BEATS.portalStart + 0.25);
  tl.to(state, { introBloom: 0.15, duration: 0.9, ease: "power2.out" }, BEATS.portalStart);
  tl.to(state, { introBloom: 0, duration: 2.2, ease: "power1.inOut" }, BEATS.portalStart + 0.9);

  tl.call(() => {
    state.introDone = true;
    onDone();
  }, undefined, BEATS.total);
  return tl;
}
