import { profile } from "./profile";

/**
 * Copy for each dimension. To extend the portfolio beyond the first threshold, add an entry here
 * (content), a matching Dimension in src/dimensions (world) and register it in
 * src/dimensions/registry.ts. The journey director already models "arrival" per chapter.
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
