import * as THREE from "three";
import type { Dimension, FrameContext } from "../../engine/types";
import { CenterSpark, Embers, Halo } from "./Accents";
import { BEATS, GATE_SCALE, LAYERS, PORTAL_RADIUS, headLocal } from "./config";
import { MandalaLayer } from "./MandalaLayer";
import { Portal } from "./Portal";

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const rand = (a: number, b: number) => a + Math.random() * (b - a);

/**
 * Dimension 0 — the sanctum gate. A procedural sigil draws itself around a
 * dormant disc which then ignites into a window onto the cosmos beyond.
 */
export class ArcaneGate implements Dimension {
  readonly id = "gate";
  readonly group = new THREE.Group();

  private readonly layers = LAYERS.map((c) => new MandalaLayer(c));
  private readonly portal = new Portal();
  private readonly halo = new Halo();
  private readonly spark = new CenterSpark();
  private readonly embers = new Embers();
  private readonly acc = new Map<object, number>();
  private readonly tmp = new THREE.Vector3();
  private burst = false;
  private ambientAcc = 0;

  constructor() {
    this.group.add(this.halo.mesh, this.portal.mesh);
    this.layers.forEach((l) => this.group.add(l.mesh));
    this.group.add(this.embers.points, this.spark.mesh);
  }

  update(ctx: FrameContext) {
    const { time, dt, state, sparks, pixelRatio } = ctx;
    const clock = state.clock;

    this.layers.forEach((l) => l.update(time, dt, state));

    // ── portal & ambience ──
    const swirl = smooth(1.4, 5.0, ctx.camZ);
    this.portal.update(time, state.portalOpen, state.expand, swirl, state.pulse, state.pulseAmp);
    const haloI = (smooth(3.0, 9.5, clock) * 0.7 + state.portalOpen * 0.6) * state.energy * state.introGlow;
    this.halo.update(time, haloI);
    this.embers.update(time, dt, state.spin, smooth(4.0, 11.0, clock), pixelRatio);

    // ── the first spark: appears, flickers, travels to the start of the first ring ──
    this.updateSpark(ctx);

    // ── drawing-head sparks ──
    if (!state.introDone || clock < BEATS.circleEnd + 0.2) this.emitHeads(ctx);

    // ── portal ignition burst ──
    if (!this.burst && state.portalOpen > 0.04) {
      this.burst = true;
      for (let i = 0; i < 360; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = GATE_SCALE * PORTAL_RADIUS * rand(0.96, 1.04);
        const sp = rand(0.5, 3.4);
        sparks.emit(
          Math.cos(a) * r, Math.sin(a) * r, 0.08,
          Math.cos(a) * sp, Math.sin(a) * sp, rand(0.2, 2.8),
          rand(0.9, 2.4), rand(2, 5.5),
        );
      }
    }

    // ── ambient motes shed by the rings, intensified by scroll velocity ──
    if (state.introDone && ctx.camZ > 0.3) {
      this.ambientAcc += dt * (9 + Math.min(ctx.scrollVelocity * 520, 170));
      while (this.ambientAcc >= 1) {
        this.ambientAcc -= 1;
        const rr = [0.47, 0.665, 0.8, 0.9, 0.975][Math.floor(Math.random() * 5)] * GATE_SCALE;
        const a = Math.random() * Math.PI * 2;
        const tang = rand(-0.5, 0.5);
        sparks.emit(
          Math.cos(a) * rr, Math.sin(a) * rr, rand(0.1, 0.55),
          -Math.sin(a) * tang + Math.cos(a) * rand(0, 0.5), Math.cos(a) * tang + Math.sin(a) * rand(0, 0.5), rand(0.2, 1.6),
          rand(0.8, 2.0), rand(1.4, 3.4),
        );
      }
    }
  }

  private updateSpark(ctx: FrameContext) {
    const clock = ctx.state.clock;
    const { sparkIn, sparkTravel, circleStart } = BEATS;
    const travelT0 = sparkIn + sparkTravel - 0.7;
    let intensity = 0;
    let size = 0.5;
    if (clock > sparkIn) {
      const appear = smooth(sparkIn, sparkIn + 0.9, clock);
      const fadeOut = 1 - smooth(circleStart + 0.05, circleStart + 0.4, clock);
      intensity = appear * fadeOut;
      size = 0.35 + 0.55 * appear + 0.25 * smooth(travelT0, circleStart, clock);
    }
    // path: centre → start (top) of the first ring in world space
    const first = this.layers[0];
    const el = first.cfg.els[0];
    const [lx, ly] = headLocal(el, 0);
    this.tmp.set(lx, ly, 0);
    first.mesh.localToWorld(this.tmp);
    const t = smooth(travelT0, circleStart - 0.05, clock);
    const e = t * t * (3 - 2 * t);
    const x = this.tmp.x * e;
    const y = this.tmp.y * e;
    const z = 0.12;
    this.spark.mesh.position.set(x, y, z);
    this.spark.update(ctx.time, intensity * (1.1 + 0.4 * Math.sin(ctx.time * 9)), size);

    // shed sparks while travelling / pulsing
    if (clock > sparkIn + 0.3 && clock < circleStart && !ctx.state.introDone) {
      const moving = t > 0 && t < 1;
      const n = moving ? 3 : 1;
      for (let i = 0; i < n; i++) {
        if (Math.random() < ctx.dt * (moving ? 90 : 38)) {
          const a = Math.random() * Math.PI * 2;
          const sp = rand(0.15, 0.7);
          ctx.sparks.emit(x, y, z, Math.cos(a) * sp, Math.sin(a) * sp, rand(0, 0.5), rand(0.5, 1.3), rand(1.4, 3));
        }
      }
    }
  }

  private emitHeads(ctx: FrameContext) {
    const { state, dt, sparks } = ctx;
    const clock = state.clock;
    for (const layer of this.layers) {
      for (const el of layer.cfg.els) {
        const pr = (clock - el.t0) / (el.t1 - el.t0);
        if (pr <= 0 || pr >= 1) continue;
        let a = (this.acc.get(el) ?? 0) + dt * 120;
        const n = Math.floor(a);
        a -= n;
        this.acc.set(el, a);
        if (n <= 0) continue;
        const [lx, ly] = headLocal(el, pr);
        this.tmp.set(lx, ly, 0);
        layer.mesh.localToWorld(this.tmp);
        for (let i = 0; i < n; i++) {
          const ang = Math.random() * Math.PI * 2;
          const sp = rand(0.12, 1.05);
          const out = rand(0.0, 0.4);
          const ox = this.tmp.x, oy = this.tmp.y;
          const len = Math.hypot(ox, oy) || 1;
          sparks.emit(
            this.tmp.x, this.tmp.y, this.tmp.z,
            Math.cos(ang) * sp + (ox / len) * out, Math.sin(ang) * sp + (oy / len) * out, rand(0.0, 0.7),
            rand(0.6, 1.7), rand(1.4, 3.6),
          );
        }
      }
    }
  }

  dispose() {
    this.layers.forEach((l) => l.dispose());
    this.portal.dispose();
    this.halo.dispose();
    this.spark.dispose();
    this.embers.dispose();
  }
}
