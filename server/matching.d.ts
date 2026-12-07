import type { Item, Match } from "../src/desk/types";
export function classify(text: string): string;
export function compare(a: Item, b: Item): Omit<Match, "question"> | null;
export function finderMatches(
  reports: Item[],
  actor: string,
): Omit<Match, "question">[];
