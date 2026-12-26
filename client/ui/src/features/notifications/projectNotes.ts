import type { Project, ProjectState } from "../../ports";
import type { NewNote } from "./notes";
import { t, reason } from "../../language";

const BUSY: ProjectState[] = ["downloading", "copying", "finding"];
const count = (n: number | null | undefined, what: string) => (n == null ? "" : t(what, { n }));

/** What the end of making a project says: it's ready, or why it isn't. Stopping it yourself says nothing. */
export function projectNote(before: Project | undefined, after: Project): NewNote | null {
  if (!before || !BUSY.includes(before.state) || BUSY.includes(after.state) || after.error === "Stopped") return null;
  const key = `project ${after.id}`;
  const { name } = after;
  if (after.state === "unreadable") return { kind: "err", title: t("notes.unreadable", { name }), key };
  if (after.state === "unfinished" || after.error) return { kind: "err", title: after.error ? t("notes.unfinished_why", { name, reason: reason(after.error) }) : t("notes.unfinished", { name }), key };
  return { kind: "ok", title: t("notes.project_ready", { name }), text: [count(after.characters, "notes.n_characters"), count(after.lines, "notes.n_lines")].filter(Boolean).join(", "), key };
}
