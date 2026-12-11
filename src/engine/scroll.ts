import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import type { ExperienceState } from "./types";

gsap.registerPlugin(ScrollTrigger);

/**
 * Maps scroll progress (0..1) onto the experience state and the copy of the
 * first dimension. It is a single scrubbed GSAP timeline, so scrolling back
 * reverses every effect — camera, portal, light and typography — exactly.
 *
 * Choreography (timeline units = fraction of the scroll runway):
 *   0.00 – 0.30  approach: rings spin up, the portal swells
 *   0.30 – 0.46  threshold: warp, golden flash, camera crosses z = 0
 *   0.46 – 0.86  glide through the cosmos, decelerating
 *   0.62 – 0.97  typography condenses out of the dark
 */
export function createScrollDirector(
  state: ExperienceState,
  overlay: HTMLElement,
  runway: HTMLElement,
) {
  const q = (s: string) => overlay.querySelectorAll<HTMLElement>(s);
  const eyebrow = q("[data-eyebrow]");
  const rule = q("[data-rule]");
  const chars = q("[data-char]");
  const words = q("[data-w]");
  const index = q("[data-index]");
  const hint = q("[data-hint-wrap]");

  const tl = gsap.timeline({
    defaults: { ease: "none" },
    scrollTrigger: {
      trigger: runway,
      start: "top top",
      end: "bottom bottom",
      scrub: 1.3,
    },
  });

  // camera: one long power2.inOut dolly, so the crossing happens at peak speed
  tl.to(state, { camZ: -14, duration: 0.86, ease: "power2.inOut" }, 0);

  // rings accelerate, portal swells to swallow the sigil
  tl.to(state, { spin: 7, duration: 0.42, ease: "power2.in" }, 0);
  tl.to(state, { spin: 1.5, duration: 0.3, ease: "power2.out" }, 0.42);
  tl.to(state, { expand: 2.15, duration: 0.4, ease: "power2.inOut" }, 0);

  // lighting & post
  tl.to(state, { energy: 1.12, duration: 0.34, ease: "power2.in" }, 0);
  tl.to(state, { bloom: 0.75, duration: 0.3, ease: "power2.in" }, 0.1);
  tl.to(state, { bloom: 0.4, duration: 0.3, ease: "power2.out" }, 0.4);
  tl.to(state, { warp: 1, duration: 0.14, ease: "power2.in" }, 0.28);
  tl.to(state, { warp: 0, duration: 0.24, ease: "power3.out" }, 0.42);
  tl.to(state, { flash: 0.5, duration: 0.06, ease: "power2.in" }, 0.355);
  tl.to(state, { flash: 0, duration: 0.1, ease: "power2.out" }, 0.415);

  // hint fades at the very first scroll
  tl.to(hint, { opacity: 0, duration: 0.035 }, 0);

  // typography
  tl.fromTo(
    eyebrow,
    { opacity: 0, letterSpacing: "1.1em", filter: "blur(10px)" },
    { opacity: 1, letterSpacing: "0.55em", filter: "blur(0px)", duration: 0.16, ease: "power2.out" },
    0.62,
  );
  tl.fromTo(
    rule,
    { opacity: 0, scaleX: 0 },
    { opacity: 1, scaleX: 1, duration: 0.14, ease: "power2.out" },
    0.68,
  );
  tl.fromTo(
    chars,
    { opacity: 0, y: 38, scale: 1.12, filter: "blur(18px)" },
    {
      opacity: 1, y: 0, scale: 1, filter: "blur(0px)",
      duration: 0.12, stagger: 0.012, ease: "power3.out",
    },
    0.7,
  );
  tl.fromTo(
    words,
    { opacity: 0, y: 14, filter: "blur(8px)" },
    { opacity: 1, y: 0, filter: "blur(0px)", duration: 0.08, stagger: 0.006, ease: "power2.out" },
    0.84,
  );
  tl.fromTo(index, { opacity: 0 }, { opacity: 1, duration: 0.06 }, 0.93);

  // make sure the timeline spans exactly 0 → 1 and exposes raw progress
  tl.to(state, { progress: 1, duration: 1 }, 0);

  return {
    refresh: () => ScrollTrigger.refresh(),
    kill: () => {
      tl.scrollTrigger?.kill();
      tl.kill();
    },
  };
}
