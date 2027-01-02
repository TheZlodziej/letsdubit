/** Before a deleted row goes: the keyboard goes on from the same button of the next one, or the one before it (DUB-217). */
export function nextRow(id: string) {
  const rows = [...document.querySelectorAll<HTMLElement>("[data-row]")];
  const at = rows.findIndex((r) => r.dataset.row === id);
  const on = document.activeElement;
  const row = rows[at];
  if (!row || (on !== document.body && !row.contains(on))) return;
  const own = [...row.querySelectorAll("button")];
  const buttons = [...((rows[at + 1] ?? rows[at - 1])?.querySelectorAll("button") ?? [])];
  // Counted from the end: a row's last buttons are the same in all of them. Delete is the last but one.
  const fromEnd = own.includes(on as HTMLButtonElement) ? own.length - own.indexOf(on as HTMLButtonElement) : 2;
  const to = buttons[buttons.length - fromEnd];
  (to?.disabled ? buttons.filter((b) => !b.disabled).at(-1) : to)?.focus();
}
