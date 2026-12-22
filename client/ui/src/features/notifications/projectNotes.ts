import type { Project, ProjectState } from "../../ports";
import type { NewNote } from "./notes";

const BUSY: ProjectState[] = ["downloading", "copying", "finding"];
const count = (n: number | null | undefined, what: string) => (n == null ? "" : `${n} ${what}${n === 1 ? "" : "s"}`);

/** What the end of making a project says: it's ready, or why it isn't. Stopping it yourself says nothing. */
export function projectNote(before: Project | undefined, after: Project): NewNote | null {
  if (!before || !BUSY.includes(before.state) || BUSY.includes(after.state) || after.error === "Stopped") return null;
  const key = `project ${after.id}`;
  const text = `“${after.name}”`;
  if (after.state === "unreadable") return { kind: "err", title: "Can’t read this video", text, key };
  if (after.state === "unfinished" || after.error) return { kind: "err", title: "Project unfinished", text: [text, after.error].filter(Boolean).join(" "), key };
  return { kind: "ok", title: "Project ready", text: [text, [count(after.characters, "character"), count(after.lines, "line")].filter(Boolean).join(", ")].filter(Boolean).join(" "), key };
}
