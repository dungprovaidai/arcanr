import { chapters } from "../content/chapters";
import type { DimensionSlot } from "../engine/loader";
import { Archive } from "./archive/Archive";
import { Beyond } from "./beyond/Beyond";
import { ArcaneGate } from "./gate/ArcaneGate";
import { Identity } from "./identity/Identity";
import { Multiverse } from "./multiverse/Multiverse";

/**
 * The worlds of the journey, in draw order. Shared / early worlds are resident from the start; later
 * chapters are `lazy`: they are built in idle time once the traveller is one dimension away, prewarmed
 * before they are ever visible, and disposed again when the traveller has moved two dimensions on.
 *
 * To add a chapter: declare its rail, atmosphere and transition in dimensions/layout.ts, implement a
 * Dimension that reads the shared ExperienceState, and register it here. The engine does not change.
 */
export function dimensionSlots(): DimensionSlot[] {
  return [
    { id: "beyond", index: null, lazy: false, create: (r) => new Beyond(r) },
    { id: "identity", index: 1, lazy: false, create: (r) => new Identity(chapters[0], r.capabilities.getMaxAnisotropy()) },
    { id: "gate", index: 0, lazy: false, create: () => new ArcaneGate() },
    { id: "multiverse", index: 2, lazy: true, create: (r) => new Multiverse(r) },
    { id: "archive", index: 3, lazy: true, create: (r) => new Archive(r) },
  ];
}
