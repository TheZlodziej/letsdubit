import type { KeyboardEvent } from "react";

/** A radio group's arrow keys: the next or the last choice is picked, as in any radio group (DUB-217). */
export function arrowsPick(e: KeyboardEvent<HTMLElement>) {
  const way = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>("[role=radio]:not(:disabled)")];
  const at = all.indexOf(document.activeElement as HTMLElement);
  if (!way || at < 0) return;
  e.preventDefault();
  e.stopPropagation();
  const to = all[(at + way + all.length) % all.length];
  to.focus();
  to.click();
}

/** One choice: Tab stops at the picked one only. */
export const radio = (picked: boolean) => ({ type: "button", role: "radio", "aria-checked": picked, tabIndex: picked ? 0 : -1 }) as const;
