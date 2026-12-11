import * as THREE from "three";
import type { Chapter } from "../../content/chapters";
import type { Dimension, FrameContext } from "../../engine/types";
import { ExitGate } from "../../engine/ExitGate";
import { JOURNEY } from "../../engine/scroll";
import { D1_EXIT_Z, PALETTES } from "../layout";
import { Fragments } from "./Fragments";
import { SpaceText } from "./SpaceText";

const S = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Distance in front of the arrival camera at which the introduction hangs. */
const TEXT_DEPTH = 9.4;

/**
 * Dimension 01 — Identity. Lives inside the cosmos of `Beyond` (which supplies the sky, nebulae and
 * stars) and adds what is specific to this chapter: shards of a broken sigil drifting at several
 * depths, and the personal introduction condensing out of the dark after arrival.
 */
export class Identity implements Dimension {
  readonly id = "identity";
  readonly group = new THREE.Group();
  private readonly fragments: Fragments;
  private readonly text: SpaceText;
  private readonly exit = new ExitGate(2.1, PALETTES[2].accent);

  constructor(chapter: Chapter, maxAniso: number) {
    const tz = JOURNEY.arriveZ - TEXT_DEPTH;
    this.fragments = new Fragments({
      count: 24,
      // keep the lane in front of the arrival camera (and the words) clear
      avoid: (x, y, z) => {
        const lane = Math.hypot(x / (7.5 + Math.abs(z) * 0.3), y / (4.2 + Math.abs(z) * 0.18));
        return (z < -2 && lane < 1.0) || Math.hypot(x, y) < 2.6 + Math.max(0, 1 - Math.abs(z) / 14) * 1.2 || Math.abs(z - tz) < 2.5 && lane < 1.5;
      },
    });
    this.text = new SpaceText(chapter, tz, maxAniso);
    this.exit.mesh.position.set(0, 0, D1_EXIT_Z);
    this.group.add(this.fragments.mesh, this.text.group, this.exit.mesh);
  }

  prewarm(renderer: THREE.WebGLRenderer) {
    this.text.prewarm(renderer);
  }

  update(ctx: FrameContext) {
    const { state, camera } = ctx;
    const windowed = ctx.camZ > 0.45;
    const visible = !windowed || state.portalOpen > 0.002 ? 1 : 0;
    this.fragments.update(ctx.time, visible, windowed);

    // the introduction exists only after arrival; it leaves quickly when the user turns back
    const arrived = state.phase === "arrival" && state.dim === 1;
    const presence = arrived ? 1 : state.phase === "reverse" && state.transFrom === 0 ? S(0.82, 0.98, state.cross) : 0;
    const dissolve = S(0.05, 0.62, state.rails[1]);
    this.text.update(ctx.time, camera.aspect, state.arrivedTime, presence, dissolve, ctx.camZ, windowed);

    // the sigil of passage that kindles ahead as the camera closes in on the end of this dimension
    let I = 0;
    let fill = 0;
    if (state.src === 1) {
      I = S(0, 0.85, state.tension);
      fill = S(0.55, 1, state.tension);
      if (state.phase === "crossing" || state.phase === "reverse") {
        I = 1 - S(0.2, 0.32, state.cross);
        fill = 1 - S(0.15, 0.27, state.cross);
      }
    }
    this.exit.update(ctx.time, I, fill);
  }

  dispose() {
    this.fragments.dispose();
    this.text.dispose();
    this.exit.dispose();
  }
}
