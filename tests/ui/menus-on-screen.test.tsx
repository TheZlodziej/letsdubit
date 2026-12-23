// DUB-96 (Jakub, 23 Dec): "sometimes select items are out of screen. also make sure if its too many items - you add a
// scrollbar".
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Menu } from "../../client/ui/src/components/Menu";
import { Select } from "../../client/ui/src/components/Select";

const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
const ROW = 34, FRAME = 10;
let field = { left: 0, top: 0, width: 120, height: 36 };
let listWidth = 280;

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {} }) as DOMRect;

// jsdom has no layout: the field is where the test puts it, a list is as tall as its items unless it has a max-height.
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    if (this.classList.contains("menu")) {
      const all = this.querySelectorAll(".mi").length * ROW + FRAME;
      return rect(parseFloat(this.style.left) || 0, parseFloat(this.style.top) || 0, listWidth, Math.min(all, parseFloat(this.style.maxHeight) || Infinity));
    }
    return this.getAttribute("role") === "combobox" ? rect(field.left, field.top, field.width, field.height) : rect(0, 0, 0, 0);
  });
});
const size = (w: number, h: number) => { vi.stubGlobal("innerWidth", w); vi.stubGlobal("innerHeight", h); };
beforeEach(() => { size(1024, 768); listWidth = 280; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function openSelect(at: typeof field, count: number) {
  field = at;
  render(<Select label="Character" value="0" onChange={() => {}} options={Array.from({ length: count }, (_, i) => ({ value: String(i), label: `Person ${i}` }))} />);
  fireEvent.click(screen.getByRole("combobox"));
  return screen.getByRole("listbox");
}
const inside = (el: HTMLElement) => {
  const r = el.getBoundingClientRect();
  expect(r.left).toBeGreaterThanOrEqual(4);
  expect(r.top).toBeGreaterThanOrEqual(4);
  expect(r.right).toBeLessThanOrEqual(innerWidth - 4);
  expect(r.bottom).toBeLessThanOrEqual(innerHeight - 4);
  return r;
};

describe("A drop-down stays inside the window (DUB-96)", () => {
  it("near the right edge (Character on the dub screen) it ends at its field's right edge", () => {
    expect(inside(openSelect({ left: 888, top: 60, width: 120, height: 36 }, 8)).right).toBe(1008);
  });

  it("with room, it starts under its field and doesn't scroll", () => {
    const list = openSelect({ left: 100, top: 60, width: 120, height: 36 }, 8);
    const r = inside(list);
    expect([r.left, r.top]).toEqual([100, 100]);
    expect(list.style.overflowY).toBe("");
  });

  it("with no room below, it opens above its field", () => {
    expect(inside(openSelect({ left: 100, top: 720, width: 120, height: 36 }, 8)).bottom).toBe(716);
  });

  it("with too many items it scrolls, without covering its field", () => {
    const below = openSelect({ left: 100, top: 200, width: 120, height: 36 }, 60);
    expect(inside(below).top).toBe(240);
    expect(below.style.overflowY).toBe("auto");
    cleanup();
    const above = openSelect({ left: 100, top: 600, width: 120, height: 36 }, 60);
    expect(inside(above).bottom).toBe(596);
    expect(above.style.overflowY).toBe("auto");
  });

  it("follows its field when the window gets smaller", () => {
    const list = openSelect({ left: 600, top: 60, width: 120, height: 36 }, 8);
    expect(inside(list).left).toBe(600);
    size(800, 300);
    fireEvent(window, new Event("resize"));
    inside(list);
    expect(list.style.overflowY).toBe("auto");
  });
});

describe("A menu stays inside the window (DUB-96)", () => {
  const openMenu = (x: number, y: number, count: number) => {
    render(<Menu label="Actions" at={{ x, y }} onClose={() => {}} items={Array.from({ length: count }, (_, i) => ({ label: `Merge into ${i}`, icon: "merge" as const }))} />);
    return screen.getByRole("menu");
  };

  it("moves in from the corner by its real size, long names included", () => {
    listWidth = 420;
    const r = inside(openMenu(1000, 750, 5));
    expect([r.right, r.bottom]).toEqual([1020, 764]);
  });

  it("with too many items it scrolls", () => {
    const menu = openMenu(300, 300, 60);
    inside(menu);
    expect(menu.style.overflowY).toBe("auto");
  });
});

describe("The list's look (DUB-96)", () => {
  it("its scrollbar is always drawn, on a Mac too, and it is never wider than the window", () => {
    expect(css).toMatch(/\.menu::-webkit-scrollbar\{[^}]*width:/);
    expect(css).toMatch(/\.menu::-webkit-scrollbar-thumb\{[^}]*background:var\(--strong\)/);
    // The app's own scrollbar-color, inherited, would turn those rules off.
    expect(css).toMatch(/\.menu\{[^}]*scrollbar-color:auto/);
    expect(css).toMatch(/\.menu\{[^}]*max-width:calc\(100vw - 8px\)/);
  });
});
