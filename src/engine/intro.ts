import gsap from "gsap";
import { BEATS } from "../dimensions/gate/config";
import type { ExperienceState } from "./types";

/**
 * The opening (~5.7 s): black → a spark → the sigil is scribed → energy gathers →
 * space fractures and the portal ruptures open. Driven by one linear drawing
 * clock with short tweens layered over it. The caller adjusts `timeScale()` to let
 * scrolling fast-forward the sequence. Only touches intro* fields so it never
 * collides with the scroll director.
 */
export function createIntro(state: ExperienceState, onDone: () => void) {
  const tl = gsap.timeline({ defaults: { ease: "none" } });
  const B = BEATS;

  tl.to(state, { clock: B.total, duration: B.total }, 0);
  tl.fromTo(state, { introDolly: 3.2 }, { introDolly: 0, duration: B.total + 0.4, ease: "power2.out" }, 0);
  tl.fromTo(state, { introRoll: 0.05 }, { introRoll: 0, duration: B.total + 0.2, ease: "power2.out" }, 0);
  tl.to(state, { introGlow: 1, duration: 0.9, ease: "power1.out" }, B.sparkIn);

  // energy accumulation → rupture
  tl.fromTo(state, { gather: 0 }, { gather: 1, duration: B.portalStart - B.gatherStart, ease: "power2.in" }, B.gatherStart);
  tl.to(state, { gather: 0, duration: 0.5, ease: "power2.out" }, B.portalStart);
  tl.to(state, { introBloom: 0.08, duration: B.portalStart - B.gatherStart, ease: "power2.in" }, B.gatherStart);

  // completion shock-wave running through the circle
  tl.set(state, { pulse: 0, pulseAmp: 1 }, B.circleEnd - 0.1);
  tl.to(state, { pulse: 1.25, duration: 1.3, ease: "power1.out" }, B.circleEnd - 0.1);
  tl.to(state, { pulseAmp: 0, duration: 0.6, ease: "power1.in" }, B.circleEnd + 0.4);
  tl.set(state, { pulse: -1 }, B.circleEnd + 1.25);

  // the portal tears open: fractures race outward, the iris dilates, space ripples
  tl.to(state, { portalOpen: 1, duration: B.portalEnd - B.portalStart, ease: "expo.out" }, B.portalStart);
  tl.to(state, { crack: 1, duration: 1.45, ease: "power2.out" }, B.portalStart - 0.05);
  tl.fromTo(state, { shock: 0 }, { shock: 1, duration: 1.5, ease: "power1.out" }, B.portalStart);
  tl.to(state, { introFlash: 0.06, duration: 0.14, ease: "power2.out" }, B.portalStart);
  tl.to(state, { introFlash: 0, duration: 0.9, ease: "power2.inOut" }, B.portalStart + 0.14);
  tl.to(state, { introBloom: 0.1, duration: 0.2, ease: "power2.out" }, B.portalStart);
  tl.to(state, { introBloom: 0, duration: 1.6, ease: "power1.inOut" }, B.portalStart + 0.2);

  tl.to(state, { hint: 1, duration: 1.2, ease: "power2.out" }, B.total - 0.2);
  tl.call(
    () => {
      state.introDone = true;
      onDone();
    },
    undefined,
    B.total,
  );
  return tl;
}
