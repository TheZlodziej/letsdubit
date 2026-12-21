/** A menu's items in order, with "|" where a divider is (Delete after it, Jakub 20 Dec 21:05). */
export function order(menu: HTMLElement): string[] {
  return [...menu.querySelectorAll<HTMLElement>("[role=menuitem], [role=separator]")].map((el) => (el.getAttribute("role") === "separator" ? "|" : el.textContent ?? ""));
}
