/**
 * Copy for each dimension. Add a new entry here (and a matching Dimension in
 * src/dimensions) to extend the portfolio beyond the first threshold.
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
    id: "threshold",
    index: "01 — The Threshold",
    eyebrow: "You have crossed over",
    title: ["Aurelian", "Vale"],
    statement:
      "Creative technologist. I shape light, motion and code into quiet worlds that feel a little like magic.",
  },
];
