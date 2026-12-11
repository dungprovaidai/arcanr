import * as THREE from "three";
import type { Dimension, FrameContext } from "./types";

/**
 * A dimension the manager knows how to build. `lazy` slots are constructed only when the journey gets
 * near them, prewarmed (shaders compiled, textures uploaded) before they are ever visible, and disposed
 * again — freeing their GPU memory — when the traveller is two dimensions away.
 */
export interface DimensionSlot {
  id: string;
  /** Journey index this slot belongs to, or null for shared / always-resident worlds. */
  index: number | null;
  lazy: boolean;
  create(renderer: THREE.WebGLRenderer): Dimension;
}

interface Entry {
  slot: DimensionSlot;
  dim: Dimension | null;
  unloadAt: number;
}

const UNLOAD_GRACE_MS = 6000;

export class DimensionManager {
  private readonly entries: Entry[];
  private queue: Entry[] = [];
  private framesSinceLoad = 0;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.Camera,
    slots: DimensionSlot[],
  ) {
    this.entries = slots.map((slot) => ({ slot, dim: null, unloadAt: 0 }));
    for (const e of this.entries) if (!e.slot.lazy) this.load(e, false);
  }

  ready(index: number) {
    return this.entries.every((e) => e.slot.index !== index || e.dim !== null);
  }

  /** Synchronous last resort (debug jumps, or the user outran the idle loader). */
  ensure(index: number) {
    for (const e of this.entries) if (e.slot.index === index && !e.dim) this.load(e, true);
  }

  /** Keep the neighbourhood of `current` resident; release what is now far away. */
  want(current: number) {
    const now = performance.now();
    for (const e of this.entries) {
      if (!e.slot.lazy || e.slot.index === null) continue;
      const near = Math.abs(e.slot.index - current) <= 1;
      if (near) {
        e.unloadAt = 0;
        if (!e.dim && !this.queue.includes(e)) this.queue.push(e);
      } else {
        this.queue = this.queue.filter((q) => q !== e);
        if (e.dim && !e.unloadAt) e.unloadAt = now + UNLOAD_GRACE_MS;
      }
    }
  }

  private load(e: Entry, immediate: boolean) {
    if (e.dim) return;
    const dim = e.slot.create(this.renderer);
    e.dim = dim;
    e.unloadAt = 0;
    this.scene.add(dim.group);
    this.prewarm(dim);
    void immediate;
  }

  private prewarm(dim: Dimension) {
    const saved = new Map<THREE.Object3D, boolean>();
    dim.group.traverse((o) => {
      saved.set(o, o.visible);
      o.visible = true;
    });
    dim.prewarm?.(this.renderer);
    try {
      this.renderer.compile(this.scene, this.camera);
    } catch {
      /* best effort */
    }
    saved.forEach((v, o) => (o.visible = v));
  }

  private unload(e: Entry) {
    if (!e.dim) return;
    this.scene.remove(e.dim.group);
    e.dim.dispose();
    e.dim = null;
    e.unloadAt = 0;
  }

  /** Called every frame: builds at most one queued dimension, and only while the user is at rest. */
  idle(resting: boolean) {
    this.framesSinceLoad++;
    const now = performance.now();
    for (const e of this.entries) if (e.dim && e.unloadAt && now > e.unloadAt && resting) this.unload(e);
    if (resting && this.queue.length && this.framesSinceLoad > 45) {
      const e = this.queue.shift()!;
      this.load(e, false);
      this.framesSinceLoad = 0;
    }
  }

  update(ctx: FrameContext) {
    for (const e of this.entries) e.dim?.update(ctx);
  }

  /** Prewarm every resident dimension (used once, before the first frame). */
  prewarmAll() {
    for (const e of this.entries) if (e.dim) this.prewarm(e.dim);
  }

  dispose() {
    for (const e of this.entries) {
      if (e.dim) {
        this.scene.remove(e.dim.group);
        e.dim.dispose();
        e.dim = null;
      }
    }
  }
}
