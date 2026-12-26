import type { FindStep } from "../../ports";
import { t } from "../../language";

/** The steps of finding lines, in order (canvas: Finding characters). */
export const STEPS: [FindStep, string][] = [
  // Jakub, 20 Dec 17:49: "do like Copying files... Detecting characters... Detecting voice lines".
  ["sound", "find.reading"],
  ["words", "find.detecting_lines"],
  ["voices", "find.detecting_characters"],
  ["group", "find.assigning"],
  // The same words as Export's steps (DUB-56).
  ["split", "find.splitting"],
  ["takes", "find.saving"],
];
export const stepName = (s: FindStep | null | undefined) => t(STEPS.find(([k]) => k === s)?.[1] ?? "find.detecting_lines");
