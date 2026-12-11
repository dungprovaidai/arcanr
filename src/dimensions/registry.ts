import * as THREE from "three";
import { chapters } from "../content/chapters";
import type { Dimension } from "../engine/types";
import { Beyond } from "./beyond/Beyond";
import { ArcaneGate } from "./gate/ArcaneGate";
import { Identity } from "./identity/Identity";

/**
 * The worlds of the journey, in draw order. To add a portfolio chapter: create its Dimension,
 * add its copy to content/chapters.ts and register it here. Each dimension reads the shared
 * ExperienceState (phase, cross, arrivedTime…) and decides for itself when it is present.
 */
export function createDimensions(renderer: THREE.WebGLRenderer): Dimension[] {
  const aniso = renderer.capabilities.getMaxAnisotropy();
  return [new Beyond(renderer), new Identity(chapters[0], aniso), new ArcaneGate()];
}
