/**
 * Personal content for Dimension 01 — Identity.
 * Edit this file only: nothing here is fictional or invented, it is simply a clear set of
 * placeholders for you to replace. The name is split into words; the last one is set in italic.
 */
export interface Profile {
  /** Small tracked line above the name. */
  eyebrow: string;
  /** Your name, one entry per word. */
  name: string[];
  /** One honest sentence about who you are and what you make. */
  statement: string;
}

export const profile: Profile = {
  eyebrow: "Dimension 01 — Identity",
  name: ["Your", "Name"],
  statement: "A single honest sentence about who you are, and the kind of worlds you make.",
};
