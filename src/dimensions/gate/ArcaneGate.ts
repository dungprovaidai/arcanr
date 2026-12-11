import * as THREE from "three";
import type { Dimension, FrameContext } from "../../engine/types";
import { CenterSpark, Embers, Halo } from "./Accents";
import { BEATS, GATE_SCALE, LAYERS, PORTAL_RADIUS, headLocal, type MandalaEl } from "./config";
import { Fractures } from "./Fractures";
import { Gimbals } from "./Gimbals";
import { MandalaLayer } from "./MandalaLayer";
import { Portal } from "./Portal";
import { Tunnel } from "./Tunnel";

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const rand = (a: number, b: number) => a + Math.random() * (b - a);

/**
 * Dimension 0 — the sanctum gate. One spark scribes the first ring, then divides
 * into tracers that construct the rest of the sigil; energy accumulates, space
 * fractures and the disc ruptures open into a window onto the cosmos beyond.
 */
export class ArcaneGate implements Dimension {
  readonly id = "gate";
  readonly group = new THREE.Group();
  /** Everything that tilts with the pointer (real 3D parallax between layers). */
  private readonly tilt = new THREE.Group();

  private readonly layers = LAYERS.map((c) => new MandalaLayer(c));
  private readonly portal = new Portal();
  private readonly tunnel = new Tunnel();
  private readonly fractures = new Fractures();
  private readonly gimbals = new Gimbals();
  private readonly halo = new Halo();
  private readonly spark = new CenterSpark();
  private readonly embers = new Embers(700);
  private readonly acc = new Map<object, number>();
  private readonly started = new Set<MandalaEl>();
  private readonly tmp = new THREE.Vector3();
  private burst = false;
  private splitBurst = false;
  private ambientAcc = 0;
  private gatherAcc = 0;

  constructor() {
    this.tilt.add(this.halo.mesh, this.tunnel.mesh, this.portal.mask, this.portal.rim, this.fractures.mesh);
    this.layers.forEach((l) => this.tilt.add(l.mesh));
    this.tilt.add(this.gimbals.group, this.embers.points);
    this.group.add(this.tilt, this.spark.mesh);
  }

  update(ctx: FrameContext) {
    const { time, dt, state, sparks, pixelRatio, camZ, mouse } = ctx;
    const clock = state.clock;
    this.emitCrossing(ctx);
    // The passage (tunnel) is not part of the gate's silhouette: it stays alive until the traveller has
    // flown through it, and only then lets go — never at the moment the camera crosses the portal plane.
    this.group.visible = camZ > -18;
    if (!this.group.visible) return;
    if (camZ <= 0.01) {
      this.hideGate(ctx);
      return;
    }
    this.emitAnticipation(ctx);
    const gateFade = smooth(0.05, 3.2, camZ);

    // ── tilt: the whole sigil turns slightly toward the pointer, so layers separate in depth ──
    const k = smooth(0.8, 7, camZ) * (0.3 + 0.7 * smooth(2.5, 5.7, clock));
    this.tilt.rotation.set(
      -mouse.y * 0.16 * k + Math.sin(time * 0.21) * 0.022 * k,
      mouse.x * 0.22 * k + Math.cos(time * 0.17) * 0.028 * k,
      0,
    );
    this.group.updateMatrixWorld(true);

    this.layers.forEach((l) => l.update(time, dt, state, camZ));

    // ── portal & ambience ──
    const swirl = smooth(1.4, 5.0, camZ);
    this.portal.update(time, state.portalOpen, state.expand, swirl, state.pulse, state.pulseAmp, state.gather);
    this.fractures.update(time, state.crack, state.portalOpen, state.expand, camZ, state.energy);
    this.tunnel.update(time, state.portalOpen, camZ > 0.45, state.arrive, state.warp, state.tension);
    const haloI =
      (smooth(1.8, 4.3, clock) * 0.7 + state.portalOpen * 0.6) * state.energy * state.introGlow * (1 + state.gather * 0.6) * gateFade;
    this.halo.update(time, haloI);
    this.embers.update(time, dt, 1 + state.spinAngle * 0.4, smooth(2.0, 4.6, clock), pixelRatio, gateFade);
    const gimI = smooth(3.0, 4.8, clock) * 0.55 * state.energy * state.introGlow * smooth(1.2, 6, camZ);
    this.gimbals.update(dt, gimI, pixelRatio, (x, y, z) => {
      sparks.emit(x, y, z, rand(-0.3, 0.3), rand(-0.3, 0.3), rand(-0.2, 0.3), rand(0.6, 1.3), rand(1.2, 2.4));
    });

    this.updateSpark(ctx);

    if (clock < BEATS.circleEnd + 0.3) this.emitHeads(ctx);
    this.emitGather(ctx);

    // ── rupture burst ──
    if (!this.burst && state.portalOpen > 0.03) {
      this.burst = true;
      for (let i = 0; i < 320; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = GATE_SCALE * PORTAL_RADIUS * rand(0.9, 1.06);
        const sp = rand(0.6, 4.2);
        sparks.emit(
          Math.cos(a) * r * 0.4, Math.sin(a) * r * 0.4, 0.08,
          Math.cos(a) * sp * 1.4, Math.sin(a) * sp * 1.4, rand(0.2, 2.8),
          rand(0.8, 2.2), rand(2, 5.5),
        );
      }
    }

    // ── ambient motes shed by the rings, intensified by scroll velocity ──
    if (state.introDone && camZ > 0.5) {
      this.ambientAcc += dt * (8 + Math.min(ctx.scrollVelocity * 520, 150));
      while (this.ambientAcc >= 1) {
        this.ambientAcc -= 1;
        const rr = [0.47, 0.665, 0.8, 0.9, 0.975][Math.floor(Math.random() * 5)] * GATE_SCALE;
        const a = Math.random() * Math.PI * 2;
        const tang = rand(-0.5, 0.5);
        sparks.emit(
          Math.cos(a) * rr, Math.sin(a) * rr, rand(0.1, 1.5),
          -Math.sin(a) * tang + Math.cos(a) * rand(0, 0.5), Math.cos(a) * tang + Math.sin(a) * rand(0, 0.5), rand(0.2, 1.6),
          rand(0.8, 2.0), rand(1.4, 3.4),
        );
      }
    }
  }

  /** Everything that belongs to the gate itself goes dark once the lens is behind it; the tunnel carries on. */
  private hideGate(ctx: FrameContext) {
    const { state, time } = ctx;
    this.tilt.rotation.set(0, 0, 0);
    this.halo.mesh.visible = false;
    this.embers.points.visible = false;
    this.gimbals.group.visible = false;
    this.portal.mask.visible = false;
    this.portal.rim.visible = false;
    this.fractures.mesh.visible = false;
    this.spark.mesh.visible = false;
    this.layers.forEach((l) => (l.mesh.visible = false));
    this.tunnel.update(time, state.portalOpen, false, state.arrive, state.warp, state.tension);
  }

  private inflowAcc = 0;
  /** Anticipation: as the camera nears the threshold the gate inhales — light streams in toward the core. */
  private emitAnticipation(ctx: FrameContext) {
    const { state, sparks, dt, quality } = ctx;
    if (state.src !== 0 || state.tension < 0.2 || quality < 1) return;
    const T = state.tension;
    this.inflowAcc += dt * (14 + 150 * T * T);
    while (this.inflowAcc >= 1) {
      this.inflowAcc -= 1;
      const a = Math.random() * Math.PI * 2;
      const rr = GATE_SCALE * rand(0.5, 1.15);
      const pull = rand(2.2, 4.2);
      const sw = rand(0.4, 1.4);
      sparks.emit(
        Math.cos(a) * rr, Math.sin(a) * rr, rand(0.1, 1.8),
        -Math.cos(a) * pull - Math.sin(a) * sw, -Math.sin(a) * pull + Math.cos(a) * sw, rand(-0.2, 0.3),
        rand(0.45, 0.8), rand(1.3, 2.8),
      );
    }
  }

  private prevCross = 0;
  private crossAcc = 0;
  private shell = false;

  /**
   * Energy shed while the crossing runs: motes peel off the rings and are drawn into the portal.
   * Symmetric — scrolling back runs the same emission in reverse.
   */
  private emitCrossing(ctx: FrameContext) {
    const { state, sparks, dt } = ctx;
    const u = state.cross;
    const moving = Math.abs(u - this.prevCross) > 1e-5 && (state.phase === "crossing" || state.phase === "reverse");
    this.prevCross = u;
    if (!moving || state.motion < 0.5) return;
    const w = smooth(0.02, 0.18, u) * (1 - smooth(0.44, 0.5, u));
    this.crossAcc += dt * 85 * w;
    while (this.crossAcc >= 1) {
      this.crossAcc -= 1;
      const rr = [0.665, 0.8, 0.9, 0.975, 0.52][Math.floor(Math.random() * 5)] * GATE_SCALE;
      const a = Math.random() * Math.PI * 2;
      const pull = rand(1.6, 3.4);
      const swirl = rand(0.6, 1.8);
      sparks.emit(
        Math.cos(a) * rr, Math.sin(a) * rr, rand(0.1, 2.4),
        -Math.cos(a) * pull - Math.sin(a) * swirl, -Math.sin(a) * pull + Math.cos(a) * swirl, -rand(0.8, 3.2),
        rand(0.55, 1.1), rand(1.2, 2.6),
      );
    }
    // one soft shell of light as the lens passes the portal plane
    const crossing = u > 0.46 && u < 0.5;
    if (crossing && !this.shell) {
      this.shell = true;
      for (let i = 0; i < 90; i++) {
        const a = Math.random() * Math.PI * 2;
        const rr = GATE_SCALE * PORTAL_RADIUS * rand(0.55, 1.0);
        const sp = rand(1.5, 5);
        sparks.emit(Math.cos(a) * rr, Math.sin(a) * rr, rand(-0.3, 0.3), Math.cos(a) * sp * 0.5, Math.sin(a) * sp * 0.5, -rand(1, 5), rand(0.7, 1.5), rand(1.4, 3.2));
      }
    } else if (!crossing && (u < 0.4 || u > 0.56)) this.shell = false;
  }

  /** World-space head of an element's drawing. */
  private headWorld(layerIdx: number, el: MandalaEl, pr: number, out: THREE.Vector3) {
    const [lx, ly] = headLocal(el, pr);
    out.set(lx, ly, 0);
    this.layers[layerIdx].mesh.localToWorld(out);
    return out;
  }

  /**
   * The first spark: kindles at the centre, flickers, travels to the top of the
   * first ring and *is* the drawing head while that ring is scribed. After the
   * ring closes it divides into tracers; later the same light gathers at the
   * core as the energy that tears the portal open.
   */
  private updateSpark(ctx: FrameContext) {
    const { state, sparks, dt, time } = ctx;
    const clock = state.clock;
    const { sparkIn, sparkTravelFrom, circleStart, splitAt, portalStart } = BEATS;
    const el = LAYERS[0].els[0];

    let x = 0, y = 0, z = 0.12;
    let I = 0;
    let size = 0.5;
    let shedding = 0;

    const appear = smooth(sparkIn, sparkIn + 0.5, clock);
    const carry = appear * (1 - smooth(splitAt, splitAt + 0.3, clock));
    if (carry > 0.001) {
      if (clock < circleStart) {
        const t = smooth(sparkTravelFrom, circleStart, clock);
        this.headWorld(0, el, 0, this.tmp);
        x = this.tmp.x * t; y = this.tmp.y * t; z = 0.12 + (this.tmp.z - 0.12) * t;
        shedding = t > 0 && t < 1 ? 3 : 1;
      } else {
        const pr = clamp01((clock - el.t0) / (el.t1 - el.t0));
        this.headWorld(0, el, pr, this.tmp);
        x = this.tmp.x; y = this.tmp.y; z = this.tmp.z;
        shedding = 2;
      }
      I = carry * (1.1 + 0.4 * Math.sin(time * 9));
      size = 0.4 + 0.55 * appear;
    }

    // the divide: the spark bursts into the tracers that build the rest
    if (!this.splitBurst && clock >= splitAt) {
      this.splitBurst = true;
      this.headWorld(0, el, 1, this.tmp);
      for (let i = 0; i < 70; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = rand(0.4, 2.6);
        sparks.emit(this.tmp.x, this.tmp.y, this.tmp.z, Math.cos(a) * sp, Math.sin(a) * sp, rand(0, 0.8), rand(0.6, 1.4), rand(1.8, 4));
      }
    }

    // gathering at the core
    const g = state.gather;
    if (g > 0.001) {
      const collapse = 1 - smooth(portalStart, portalStart + 0.45, clock);
      const gi = g * g * 2.0 * collapse * (1 + 0.18 * Math.sin(time * 31));
      if (gi > I) {
        x = 0; y = 0; z = 0.12;
        I = gi;
        size = 0.6 + 1.7 * g * (0.4 + 0.6 * collapse);
        shedding = 0;
      }
    }
    this.spark.mesh.position.set(x, y, z);
    this.spark.update(time, I, size);

    if (shedding && !state.introDone) {
      for (let i = 0; i < shedding; i++) {
        if (Math.random() < dt * 40) {
          const a = Math.random() * Math.PI * 2;
          const sp = rand(0.15, 0.8);
          sparks.emit(x, y, z, Math.cos(a) * sp, Math.sin(a) * sp, rand(0, 0.5), rand(0.5, 1.3), rand(1.4, 3));
        }
      }
    }
  }

  /** Light streams inward from the rings and is swallowed by the core. */
  private emitGather(ctx: FrameContext) {
    const { state, dt, sparks } = ctx;
    const g = state.gather;
    if (g < 0.01 || state.clock > BEATS.portalStart + 0.1) return;
    this.gatherAcc += dt * (40 + 340 * g * g);
    while (this.gatherAcc >= 1) {
      this.gatherAcc -= 1;
      const a = Math.random() * Math.PI * 2;
      const dist = rand(1.1, 3.7);
      const px = Math.cos(a) * dist;
      const py = Math.sin(a) * dist;
      const v = 2.1 * dist * rand(0.85, 1.1);
      const sw = rand(0.2, 0.9) * dist * 0.3;
      sparks.emit(
        px, py, rand(0.05, 1.5),
        -Math.cos(a) * v - Math.sin(a) * sw, -Math.sin(a) * v + Math.cos(a) * sw, rand(-0.3, 0.1),
        0.9, rand(1.8, 4.2),
      );
    }
  }

  private emitHeads(ctx: FrameContext) {
    const { state, dt, sparks } = ctx;
    const clock = state.clock;
    this.layers.forEach((layer, li) => {
      for (const el of layer.cfg.els) {
        const pr = (clock - el.t0) / (el.t1 - el.t0);
        if (pr <= 0 || pr >= 1) continue;
        this.headWorld(li, el, pr, this.tmp);
        // a tracer is born: small flare where it starts to scribe
        if (!this.started.has(el)) {
          this.started.add(el);
          for (let i = 0; i < 16; i++) {
            const ang = Math.random() * Math.PI * 2;
            const sp = rand(0.3, 1.6);
            sparks.emit(this.tmp.x, this.tmp.y, this.tmp.z, Math.cos(ang) * sp, Math.sin(ang) * sp, rand(0, 0.6), rand(0.5, 1.2), rand(1.6, 3.4));
          }
        }
        let a = (this.acc.get(el) ?? 0) + dt * 90;
        const n = Math.floor(a);
        a -= n;
        this.acc.set(el, a);
        if (n <= 0) continue;
        const ox = this.tmp.x, oy = this.tmp.y;
        const len = Math.hypot(ox, oy) || 1;
        for (let i = 0; i < n; i++) {
          const ang = Math.random() * Math.PI * 2;
          const sp = rand(0.12, 1.05);
          const out = rand(0.0, 0.4);
          sparks.emit(
            ox, oy, this.tmp.z,
            Math.cos(ang) * sp + (ox / len) * out, Math.sin(ang) * sp + (oy / len) * out, rand(0.0, 0.7),
            rand(0.6, 1.5), rand(1.4, 3.4),
          );
        }
      }
    });
  }

  dispose() {
    this.layers.forEach((l) => l.dispose());
    this.portal.dispose();
    this.tunnel.dispose();
    this.fractures.dispose();
    this.gimbals.dispose();
    this.halo.dispose();
    this.spark.dispose();
    this.embers.dispose();
  }
}
