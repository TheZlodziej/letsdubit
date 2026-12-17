// Drives the app's own Select (DUB-29): opens it and picks an option by its value.
import { fireEvent, waitFor } from "@testing-library/react";

type Target = HTMLElement | (() => HTMLElement);
const get = (t: Target) => (typeof t === "function" ? t() : t);
const list = () => document.querySelector<HTMLElement>("[role=listbox][data-select]");

/** Opens the select (waiting for it to be on and to have the option) and picks `value`. */
export async function choose(t: Target, value: string) {
  await waitFor(() => {
    const el = get(t);
    if (el.getAttribute("aria-expanded") !== "true") fireEvent.click(el);
    const o = list()?.querySelector<HTMLElement>(`[role=option][data-value="${value.replace(/["\\]/g, "\\$&")}"]`);
    if (!o) throw new Error(`no option ${value}`);
    fireEvent.click(o);
  });
}

/** The options' text, read with the list open; it closes again. */
export function optionsOf(t: Target): string[] {
  const el = get(t);
  fireEvent.click(el);
  const names = [...(list()?.querySelectorAll("[role=option]") ?? [])].map((o) => o.textContent ?? "");
  fireEvent.keyDown(list() ?? el, { key: "Escape" });
  return names;
}
