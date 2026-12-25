// DUB-135 (Jakub, 25 Dec): "The number of people selection should allow for either "detect automatically" or input a
// number. the language slection should contain all model's supported language and should have search box. Add clear and
// undo button which sets detect automatically for both."
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../../client/ui/src/App";
import { desktop } from "./fakes/platform";
import { create } from "./fakes/create";
import { choose, optionsOf } from "./fakes/select";

const read = (f: string) => readFileSync(resolve(__dirname, "../..", f), "utf8");
const css = read("client/ui/src/components/app.css");
afterEach(cleanup);

async function newProject() {
  const d = desktop();
  render(<App platform={d.platform} />);
  fireEvent.click(await screen.findByRole("button", { name: "New project" }));
  const dialog = await screen.findByRole("dialog", { name: "New project" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Select from files" }));
  await within(dialog).findByText("space-pirates-ep4.mkv");
  return { d, dialog };
}
async function regenerating() {
  const d = desktop();
  d.projects.rows = [{ id: "p", name: "Pilot", lengthMs: 33_000, editedMs: Date.now(), state: "ready", percent: null, characters: 1, lines: 2 }];
  render(<App platform={d.platform} />);
  const again = async () => {
    fireEvent.contextMenu((await screen.findByText("Pilot", { selector: "[data-name]" })).closest(".tr")!);
    fireEvent.click(screen.getByRole("menuitem", { name: "Regenerate" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Characters and lines" }));
    return screen.getByRole("alertdialog", { name: "Regenerate the lines of Pilot?" });
  };
  return { d, dialog: await again(), again };
}
const chars = (box: HTMLElement) => within(box).getByLabelText("Characters") as HTMLInputElement;
const lang = (box: HTMLElement) => within(box).getByLabelText("Spoken language") as HTMLButtonElement;
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
/** A button inside the same field. */
const button = (field: HTMLElement, name: string) => within(field.closest(".fld-mask") as HTMLElement).queryByRole("button", { name }) as HTMLButtonElement | null;

describe.each([["New project", newProject], ["Regenerate", regenerating]] as const)("%s: characters and language", (_, open) => {
  it("both start at Detect automatically, with nothing to clear", async () => {
    const { dialog } = await open();
    expect([chars(dialog).value, chars(dialog).placeholder, lang(dialog).textContent]).toEqual(["", "Detect automatically", "Detect automatically"]);
    for (const f of [chars(dialog), lang(dialog)]) {
      expect(button(f, "Clear")).toBeNull();
      expect(button(f, "Use default")!.disabled).toBe(true);
    }
  });

  it("the number is typed: digits only, from 1 to the most a project can have", async () => {
    const { dialog } = await open();
    const most = /CHARACTERS_MAX: usize = (\d+)/.exec(read("client/core/src/script.rs"))![1];
    for (const [typed, kept] of [["12", "12"], ["1", "1"], ["0", ""], ["-3x", "3"], ["abc", ""], ["999", most]]) {
      type(chars(dialog), typed);
      expect([typed, chars(dialog).value]).toEqual([typed, kept]);
    }
  });

  // Jakub, 25 Dec: "I still cannot input the number of characters myself": it looked like a list to pick from.
  it("a press anywhere in the field says a number can be typed", async () => {
    const { dialog } = await open();
    const field = chars(dialog);
    act(() => field.blur());
    expect(field.placeholder).toBe("Detect automatically");
    expect(within(field.closest(".fld-mask") as HTMLElement).queryByRole("combobox")).toBeNull();
    fireEvent.mouseDown(field.closest(".fld-mask")!);
    expect(document.activeElement).toBe(field);
    expect(field.placeholder).toBe("Type a number");
    type(field, "3");
    fireEvent.click(button(field, "Use default")!);
    act(() => field.blur());
    expect([field.value, field.placeholder]).toEqual(["", "Detect automatically"]);
  });

  // Jakub, 25 Dec: "you can add +/- icons for number inputs".
  it("- and + change the number, from 1 to 40", async () => {
    const { dialog } = await open();
    const field = chars(dialog);
    const less = button(field, "Decrease Characters")!, more = button(field, "Increase Characters")!;
    expect([less.disabled, more.disabled]).toEqual([true, false]);
    fireEvent.click(more);
    expect([field.value, less.disabled]).toEqual(["1", true]);
    fireEvent.click(more);
    fireEvent.click(more);
    fireEvent.click(less);
    expect(field.value).toBe("2");
    type(field, "40");
    expect(more.disabled).toBe(true);
  });

  it("every language the model knows is there by name, after Detect automatically", async () => {
    const { dialog } = await open();
    await waitFor(() => expect(optionsOf(lang(dialog))).toEqual(["Detect automatically", "Cantonese", "English", "German", "Haitian Creole", "Polish", "Portuguese", "Spanish"]));
  });

  it.each(["Clear", "Use default"])("%s puts each field back to Detect automatically", async (name) => {
    const { dialog } = await open();
    type(chars(dialog), "3");
    await choose(lang(dialog), "pl");
    expect(lang(dialog).textContent).toBe("Polish");
    fireEvent.click(button(lang(dialog), name)!);
    expect([chars(dialog).value, lang(dialog).textContent]).toEqual(["3", "Detect automatically"]);
    fireEvent.click(button(chars(dialog), name)!);
    expect(chars(dialog).value).toBe("");
  });
});

describe("The search box", () => {
  async function opened() {
    const { d, dialog } = await newProject();
    fireEvent.click(lang(dialog));
    const search = await within(dialog).findByRole("searchbox", { name: "Search languages" });
    const left = () => within(dialog).queryAllByRole("option").map((o) => o.textContent);
    await waitFor(() => expect(left()).toHaveLength(8));
    return { d, dialog, search, left };
  }

  it("has the cursor, narrows the list, and Enter picks the first without making the project", async () => {
    const { d, dialog, search, left } = await opened();
    expect(document.activeElement).toBe(search);
    type(search, "PO");
    expect(left()).toEqual(["Polish", "Portuguese"]);
    // jsdom sends no form on Enter: the app has to stop it.
    expect(fireEvent.keyDown(search, { key: "Enter" })).toBe(false);
    expect(within(dialog).queryByRole("listbox")).toBeNull();
    expect(lang(dialog).textContent).toBe("Polish");
    expect(d.projects.hints).toEqual([]);
    // Opened again, it starts empty.
    fireEvent.click(lang(dialog));
    expect(left()).toHaveLength(8);
  });

  it("says when nothing is found; Enter then does nothing, and Escape closes only the list", async () => {
    const { dialog, search, left } = await opened();
    type(search, "klingon");
    expect(left()).toEqual([]);
    expect(within(dialog).getByText("Nothing found")).toBeTruthy();
    fireEvent.keyDown(search, { key: "Enter" });
    expect(within(dialog).getByRole("listbox")).toBeTruthy();
    fireEvent.keyDown(search, { key: "Escape" });
    expect(within(dialog).queryByRole("listbox")).toBeNull();
    expect(screen.getByRole("dialog", { name: "New project" })).toBeTruthy();
    expect(document.activeElement).toBe(lang(dialog));
  });

  it("Down goes into the list and Up from its first language comes back", async () => {
    const { search } = await opened();
    type(search, "po");
    fireEvent.keyDown(search, { key: "ArrowDown" });
    expect(document.activeElement!.textContent).toBe("Polish");
    fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" });
    expect(document.activeElement).toBe(search);
  });

  // Seen in my copy: with Polish chosen, the list opened at its top.
  it("opens with the chosen language in view, and Down goes to it", async () => {
    const { dialog } = await opened();
    fireEvent.click(within(dialog).getByRole("option", { name: "Polish" }));
    const top = vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (this: HTMLElement) { return this.dataset.value === "pl" ? 500 : 0; });
    fireEvent.click(lang(dialog));
    expect(document.querySelector("[data-search]")!.scrollTop).toBe(500);
    top.mockRestore();
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(document.activeElement!.textContent).toBe("Polish");
  });

  it("stays on top while the list scrolls", () => {
    expect(css).toMatch(/\.sel-search\{[^}]*position:sticky;top:0/);
  });
});

describe("What was chosen is used", () => {
  it("New project passes it on", async () => {
    const { d, dialog } = await newProject();
    type(chars(dialog), "12");
    await choose(lang(dialog), "yue");
    await create(dialog);
    await waitFor(() => expect(d.projects.hints).toEqual([{ characters: 12, language: "yue" }]));
  });

  // Found on 25 Dec: Regenerate ignored what was chosen in New project.
  it("Regenerate starts with what the project was made with, and uses it", async () => {
    const { d, dialog, again } = await regenerating();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    act(() => void d.projects.update("p", { find: { characters: 3, language: "pl" } }));
    const box = await again();
    await waitFor(() => expect([chars(box).value, lang(box).textContent]).toEqual(["3", "Polish"]));
    fireEvent.click(within(box).getByRole("button", { name: "Regenerate lines" }));
    await waitFor(() => expect(d.projects.foundAgain[0].hints).toEqual({ characters: 3, language: "pl" }));
  });

  it("Regenerate passes it on, and Cancel forgets it: it starts at Detect automatically again", async () => {
    const { d, dialog, again } = await regenerating();
    type(chars(dialog), "2");
    await choose(lang(dialog), "pl");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    const box = await again();
    expect([chars(box).value, lang(box).textContent]).toEqual(["", "Detect automatically"]);
    type(chars(box), "2");
    await choose(lang(box), "pl");
    fireEvent.click(within(box).getByRole("button", { name: "Regenerate lines" }));
    await waitFor(() => expect(d.projects.foundAgain).toEqual([{ id: "p", voices: false, hints: { characters: 2, language: "pl" } }]));
  });
});

// Seen in my copy: Detect automatically was grey in one field and black in the other.
it("Detect automatically looks the same in both fields", () => {
  expect(css).toMatch(/\.find-options>div>\.fld-mask>input:not\(:focus\)::placeholder\{color:var\(--text\)\}/);
});
