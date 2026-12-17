import type { FindStep } from "../../ports";

/** The steps of finding lines, in order (canvas: Finding characters). */
export const STEPS: [FindStep, string][] = [
  ["sound", "Getting the sound"],
  ["words", "Writing down what is said"],
  ["voices", "Telling the voices apart"],
  ["sounds", "Listening for laughs and sighs"],
  ["group", "Grouping lines into characters"],
];
export const stepName = (s: FindStep | null | undefined) => STEPS.find(([k]) => k === s)?.[1] ?? "Finding lines";

export const LANGUAGES: [string, string][] = [["", "Detect automatically"], ["en", "English"], ["pl", "Polish"], ["de", "German"], ["es", "Spanish"], ["fr", "French"], ["it", "Italian"], ["pt", "Portuguese"], ["uk", "Ukrainian"], ["ja", "Japanese"]];
