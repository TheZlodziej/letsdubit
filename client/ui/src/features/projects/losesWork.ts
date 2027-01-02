import { t } from "../../language";

/** Something the app is doing with a project, which closing it ends. */
export interface Work { name: string; kind: "made" | "exported" | "edited" }

const TEXT: Record<Work["kind"], string> = { made: "app.being_made", exported: "app.being_exported", edited: "app.being_edited" };

/** What is lost when the app closes now, the same short text for all of them (Jakub, 2 Jan, DUB-219). */
export const losesWork = (work: Work[]): string => work.map(({ name, kind }) => t(TEXT[kind], { name })).join(" ");
