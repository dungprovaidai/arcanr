import { profile } from "./profile";

/**
 * Copy for each dimension. Dimension 01 is rendered as typography inside the 3D world
 * (see dimensions/identity); the others only need a name for the arrival title.
 * The worlds themselves, their camera rails and their transitions are declared in
 * dimensions/layout.ts; personal content lives in profile.ts, projects.ts and knowledge.ts.
 */
export interface Chapter {
  id: string;
  index: string;
  eyebrow: string;
  title: string[]; // words; the last one is rendered in italic
  statement: string;
}

export const chapters: Chapter[] = [
  {
    id: "identity",
    index: "01",
    eyebrow: profile.eyebrow,
    title: profile.name,
    statement: profile.statement,
  },
];

export interface DimensionMeta {
  index: string;
  name: string;
  line: string;
}

/** Arrival titles. */
export const dimensionMeta: DimensionMeta[] = [
  { index: "00", name: "The Gateway", line: "Scroll to cross" },
  { index: "01", name: "Identity", line: "" },
  { index: "02", name: "The Multiverse", line: "Each portal is a world. Scroll to approach, click to enter." },
  { index: "03", name: "The Archive", line: "Move across the symbols. Click one to inspect it. Scroll to orbit." },
];
