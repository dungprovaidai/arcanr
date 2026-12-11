/**
 * Dimension 02 — The Multiverse. Every entry becomes one floating portal; add, remove or reorder
 * entries and the rail, the portals and their labels re-lay themselves out.
 *
 * The entries below are PLACEHOLDERS: replace them with real projects. Nothing here is a claim
 * about anyone — fill `summary`, `tags`, `year` and `url` honestly.
 *
 * `world` selects the miniature world rendered inside the portal:
 *   orbit   — a small star with orbiting bodies
 *   crystal — a faceted cavern of glowing cells
 *   tide    — layered waves under a low sun
 *   lattice — a perspective corridor of square gates
 *   bloom   — a rotating kaleidoscopic flower
 */
export type WorldKind = "orbit" | "crystal" | "tide" | "lattice" | "bloom";

export interface Project {
  id: string;
  title: string;
  world: WorldKind;
  /** Accent colour of the portal (any CSS hex). The frame is always arcane gold; this tints the world. */
  accent: string;
  summary: string;
  tags: string[];
  year?: string;
  /** If set, the portal can open the real project in a new tab. */
  url?: string;
}

export const projects: Project[] = [
  {
    id: "project-01",
    title: "Project One",
    world: "orbit",
    accent: "#ffa133",
    summary: "Placeholder. Describe in one honest sentence what this world is and what you did in it.",
    tags: ["Tag", "Tag"],
  },
  {
    id: "project-02",
    title: "Project Two",
    world: "crystal",
    accent: "#9d7bff",
    summary: "Placeholder. Replace this entry in src/content/projects.ts with a real project.",
    tags: ["Tag", "Tag"],
  },
  {
    id: "project-03",
    title: "Project Three",
    world: "tide",
    accent: "#ff6b8a",
    summary: "Placeholder. Add a url and this portal will open the project in a new tab.",
    tags: ["Tag", "Tag"],
  },
  {
    id: "project-04",
    title: "Project Four",
    world: "lattice",
    accent: "#3fd6c4",
    summary: "Placeholder. Each portal is a different miniature world; choose one with `world`.",
    tags: ["Tag", "Tag"],
  },
  {
    id: "project-05",
    title: "Project Five",
    world: "bloom",
    accent: "#5aa8ff",
    summary: "Placeholder. Add as many projects as you need; the journey lengthens with them.",
    tags: ["Tag", "Tag"],
  },
];
