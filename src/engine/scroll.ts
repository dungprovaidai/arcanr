import type { ExperienceState } from "./types";

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const S = (t: number) => {
  t = clamp01(t);
  return t * t * (3 - 2 * t);
};
const seg = (p: number, start: number, dur: number) => clamp01((p - start) / dur);
const out3 = (t: number) => 1 - Math.pow(1 - t, 3);
const out2 = (t: number) => 1 - (1 - t) * (1 - t);
/** Smooth bump centred on c with half-width w. */
const bump = (p: number, c: number, w: number) => {
  const x = clamp01(1 - Math.abs(p - c) / w);
  return x * x * (3 - 2 * x);
};

export const CAM_START = 13.4;
export const CAM_END = -15;

/**
 * Scroll → experience. Native scroll position gives a target; a critically damped
 * spring turns it into `progress`; every visual value is then a *pure function*
 * of `progress`. There is no timeline with its own memory, so scrolling forward
 * and back always retraces exactly the same frames, and the spring keeps
 * velocity continuous (no jerks at the start or end of a gesture).
 */
export function createScrollDirector(state: ExperienceState, overlay: HTMLElement, runway: HTMLElement) {
  const q = (s: string) => Array.from(overlay.querySelectorAll<HTMLElement>(s));
  const eyebrow = q("[data-eyebrow]");
  const rule = q("[data-rule]");
  const chars = q("[data-char]");
  const words = q("[data-w]");
  const hint = q("[data-hint-wrap]");

  let x = 0; // smoothed progress
  let v = 0; // spring velocity
  let target = 0;
  let maxScroll = 1;
  const omega = 6.2;

  const measure = () => {
    maxScroll = Math.max(1, runway.offsetHeight - window.innerHeight);
  };
  measure();
  window.addEventListener("resize", measure);

  // cache last written values so settled text costs nothing
  const last = new Map<HTMLElement, number>();
  const write = (el: HTMLElement, t: number, fn: (e: HTMLElement, t: number) => void) => {
    if (Math.abs((last.get(el) ?? -1) - t) < 0.0015) return;
    last.set(el, t);
    fn(el, t);
  };

  const evaluate = (p: number) => {
    const s = state;
    s.progress = p;
    const u = clamp01(p / 0.86);
    // slow start, peak speed exactly while crossing, long deceleration afterwards
    const e = S(u) * 0.88 + u * 0.12;
    s.camZ = CAM_START + (CAM_END - CAM_START) * e;

    s.spinAngle = 3.4 * S(p / 0.5) + 0.8 * p;
    s.expand = 1 + 0.22 * S(p / 0.42);
    s.energy = 1 + 0.14 * bump(p, 0.22, 0.22);
    s.bloom = 0.4 + 0.42 * bump(p, 0.3, 0.2);
    s.warp = 0.8 * bump(p, 0.4, 0.12);
    s.flash = 0.2 * bump(p, 0.41, 0.045);
    s.fovKick = 13 * bump(p, 0.4, 0.15);
    s.roll = 0.07 * S(p / 0.4) - 0.07 * S((p - 0.4) / 0.32);

    // typography condenses out of the dark in the new dimension
    eyebrow.forEach((el) =>
      write(el, seg(p, 0.62, 0.16), (n, t) => {
        const k = out2(t);
        n.style.opacity = String(k);
        n.style.letterSpacing = `${1.1 - 0.55 * k}em`;
        n.style.filter = t >= 1 ? "none" : `blur(${(1 - k) * 10}px)`;
      }),
    );
    rule.forEach((el) =>
      write(el, seg(p, 0.68, 0.14), (n, t) => {
        const k = out2(t);
        n.style.opacity = String(k);
        n.style.transform = `scaleX(${k})`;
      }),
    );
    chars.forEach((el, i) =>
      write(el, seg(p, 0.7 + i * 0.012, 0.12), (n, t) => {
        const k = out3(t);
        n.style.opacity = String(k);
        n.style.transform = t >= 1 ? "none" : `translateY(${(1 - k) * 38}px) scale(${1 + (1 - k) * 0.12})`;
        n.style.filter = t >= 1 ? "none" : `blur(${(1 - k) * 18}px)`;
      }),
    );
    words.forEach((el, i) =>
      write(el, seg(p, 0.84 + i * 0.006, 0.08), (n, t) => {
        const k = out2(t);
        n.style.opacity = String(k);
        n.style.transform = t >= 1 ? "none" : `translateY(${(1 - k) * 14}px)`;
        n.style.filter = t >= 1 ? "none" : `blur(${(1 - k) * 8}px)`;
      }),
    );
    const hintAlpha = s.hint * (1 - S(p / 0.04));
    hint.forEach((el) => write(el, hintAlpha, (n, t) => (n.style.opacity = String(t))));
  };

  evaluate(0);

  return {
    /** Advance the spring; call once per frame. */
    update(dt: number) {
      target = clamp01(window.scrollY / maxScroll);
      const h = 1 / 120;
      let rem = Math.min(dt, 0.1);
      while (rem > 1e-5) {
        const step = Math.min(h, rem);
        rem -= step;
        const a = omega * omega * (target - x) - 2 * omega * v;
        v += a * step;
        x += v * step;
      }
      x = clamp01(x);
      if (Math.abs(target - x) < 1e-5 && Math.abs(v) < 1e-4) {
        x = target;
        v = 0;
      }
      evaluate(x);
    },
    /** Jump without easing (debugging / deep links). */
    snap(p: number) {
      x = target = clamp01(p);
      v = 0;
      evaluate(x);
    },
    kill() {
      window.removeEventListener("resize", measure);
    },
  };
}
