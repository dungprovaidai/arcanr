/**
 * Adaptive rendering quality. Watches a smoothed frame time and walks a ladder of pixel ratios —
 * down quickly when the machine cannot hold ~38 fps, back up slowly when there is clear headroom.
 * It never acts while a transition or the opening is running (a resize reallocates render targets).
 */
export class QualityGovernor {
  private readonly levels: number[];
  private idx: number;
  private avg = 1 / 60;
  private slow = 0;
  private fast = 0;
  private settle = 0;
  private cooldown = 0;

  constructor(dpr: number, cap = 1.5) {
    const top = Math.min(dpr, cap);
    this.levels = [0.75, 1, 1.25, 1.5].filter((l) => l < top - 0.01);
    this.levels.push(top);
    this.idx = this.levels.length - 1;
  }

  get pixelRatio() {
    return this.levels[this.idx];
  }

  /** 0 = lowest, 2 = full. */
  get tier() {
    return this.idx <= 0 ? 0 : this.idx >= this.levels.length - 1 ? 2 : 1;
  }

  /** Returns true if the pixel ratio changed. `busy` freezes decisions (transitions, opening, hidden tab). */
  update(rawDt: number, busy: boolean): boolean {
    if (busy || rawDt > 0.25) {
      this.slow = this.fast = 0;
      return false;
    }
    if (this.settle < 90) {
      this.settle++;
      return false;
    }
    this.avg += (rawDt - this.avg) * 0.05;
    this.cooldown = Math.max(0, this.cooldown - rawDt);
    if (this.avg > 1 / 38) {
      this.slow++;
      this.fast = 0;
    } else if (this.avg < 1 / 54) {
      this.fast++;
      this.slow = 0;
    } else {
      this.slow = this.fast = 0;
    }
    if (this.slow > 90 && this.idx > 0) {
      this.idx--;
      return this.reset(1 / 60);
    }
    if (this.fast > 600 && this.cooldown <= 0 && this.idx < this.levels.length - 1) {
      this.idx++;
      return this.reset(1 / 40);
    }
    return false;
  }

  private reset(avg: number) {
    this.slow = this.fast = 0;
    this.avg = avg;
    this.cooldown = 8;
    return true;
  }
}
