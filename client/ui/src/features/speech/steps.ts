import type { FindStep } from "../../ports";

/** The steps of finding lines, in order (canvas: Finding characters). */
export const STEPS: [FindStep, string][] = [
  // Jakub, 20 Dec 17:49: "do like Copying files... Detecting characters... Detecting voice lines".
  ["sound", "Reading the sound…"],
  ["words", "Detecting voice lines…"],
  ["voices", "Detecting characters…"],
  ["group", "Assigning lines to characters…"],
  // The same words as Export's steps (DUB-56).
  ["split", "Splitting voices from music…"],
  ["takes", "Saving each voice…"],
];
export const stepName = (s: FindStep | null | undefined) => STEPS.find(([k]) => k === s)?.[1] ?? "Detecting voice lines…";

export const LANGUAGES: [string, string][] = [["", "Detect automatically"], ["en", "English"], ["pl", "Polish"], ["de", "German"], ["es", "Spanish"], ["fr", "French"], ["it", "Italian"], ["pt", "Portuguese"], ["uk", "Ukrainian"], ["ja", "Japanese"]];
