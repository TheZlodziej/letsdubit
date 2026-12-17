// DUB-29 (Jakub, 17 Dec 03:52): "use that select component you made everywhere instead of the default one so the
// style is consistent".
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { Select, type SelectOption } from "../../client/ui/src/components/Select";
import { choose, optionsOf } from "./fakes/select";

const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
afterEach(cleanup);

const OPTS: SelectOption[] = [
  { value: "", label: "Nobody" },
  { value: "v", label: "Vela", swatch: "#8B5CF6" },
  { value: "b", label: "Bolt", swatch: "#E5484D" },
  { value: "x", label: "Gone", disabled: true },
];
function Host({ start = "v", disabled = false }: { start?: string; disabled?: boolean }) {
  const [v, setV] = useState(start);
  return <><label htmlFor="who">Character</label><Select id="who" value={v} options={OPTS} onChange={setV} disabled={disabled} /><button type="button">Elsewhere</button></>;
}
const pick = () => screen.getByLabelText("Character") as HTMLButtonElement;

describe("The app's own Select (DUB-29)", () => {
  it("no screen uses the browser's own select", () => {
    const root = resolve(__dirname, "../../client/ui/src");
    const files: string[] = [];
    const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (p.endsWith(".tsx")) files.push(p); } };
    walk(root);
    expect(files.filter((f) => /<select\b/.test(readFileSync(f, "utf8"))).map((f) => f.slice(root.length + 1))).toEqual([]);
  });

  it("shows the picked option with its square, as a field", () => {
    render(<Host />);
    expect(pick().getAttribute("role")).toBe("combobox");
    expect(pick().textContent).toBe("Vela");
    expect(pick().value).toBe("v");
    expect((pick().querySelector(".menu-swatch") as HTMLElement).style.background).toBe("rgb(139, 92, 246)");
    expect(pick().className).toContain("fld");
    expect(css).toMatch(/\.sel\{[^}]*display:flex/);
  });

  it("opens a list of options with their squares; picking one changes it and closes the list", async () => {
    render(<Host />);
    fireEvent.click(pick());
    const list = screen.getByRole("listbox", { name: "Character" });
    const opts = within(list).getAllByRole("option");
    expect(opts.map((o) => o.textContent)).toEqual(["Nobody", "Vela", "Bolt", "Gone"]);
    expect(opts[1].getAttribute("aria-selected")).toBe("true");
    expect(opts[2].querySelector(".menu-swatch")).toBeTruthy();
    expect((opts[3] as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(opts[2]);
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(pick().textContent).toBe("Bolt");
  });

  it("keys: Down opens it on the picked option, Down and Up move, Enter picks, Escape closes back on the field", () => {
    render(<Host />);
    pick().focus();
    fireEvent.keyDown(pick(), { key: "ArrowDown" });
    expect(document.activeElement?.textContent).toBe("Vela");
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(document.activeElement?.textContent).toBe("Bolt");
    fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" });
    fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" });
    expect(document.activeElement?.textContent).toBe("Nobody");
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(document.activeElement).toBe(pick());
    expect(pick().textContent).toBe("Vela");
  });

  it("a press elsewhere closes it", () => {
    render(<Host />);
    fireEvent.click(pick());
    fireEvent.pointerDown(screen.getByRole("button", { name: "Elsewhere" }));
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("the focused option is shaded like a hovered one, with no browser focus ring (seen in my copy)", () => {
    expect(css).toMatch(/\.mi:focus-visible\{[^}]*outline:none/);
  });

  it("off, it doesn't open", () => {
    render(<Host disabled />);
    expect(pick().disabled).toBe(true);
  });

  it("the test helpers drive it", async () => {
    render(<Host />);
    expect(optionsOf(pick)).toEqual(["Nobody", "Vela", "Bolt", "Gone"]);
    expect(screen.queryByRole("listbox")).toBeNull();
    await choose(pick, "");
    expect(pick().textContent).toBe("Nobody");
  });
});
