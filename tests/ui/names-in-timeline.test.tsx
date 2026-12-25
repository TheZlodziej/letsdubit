// DUB-147: "the people column should be resizable or full character name on hover should appear" (Jakub, 25 Dec).
// docs/tasks/names-in-timeline/design.md.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import type { Script } from "../../client/ui/src/ports";
import { desktop } from "./fakes/platform";

const LONG = "The Very Old Lighthouse Keeper";
const SCRIPT: Script = {
  characters: [{ id: "k", name: LONG, colour: "#8B5CF6" }, { id: "b", name: "Bolt", colour: "#2FBAA4" }],
  lines: [{ id: "1", character: "k", startMs: 2_000, endMs: 3_000, text: "One." }],
};

async function editor() {
  const d = desktop();
  d.projects.rows = [{ id: "p", name: "Pilot", lengthMs: 33_000, editedMs: Date.now(), state: "ready", percent: null }];
  d.projects.scripts.p = structuredClone(SCRIPT);
  render(<App platform={d.platform} />);
  const name = await screen.findByText("Pilot", { selector: "[data-name]" });
  fireEvent.click(within(name.closest(".tr") as HTMLElement).getByRole("button", { name: "Edit Pilot" }));
  await waitFor(() => expect(document.querySelector(".tl-block")).toBeTruthy());
}
const tracks = () => document.querySelector("[data-tracks]") as HTMLElement;
const names = () => tracks().style.getPropertyValue("--names");
const edge = () => screen.getByRole("separator", { name: "Resize names" });
const drag = (by: number) => {
  const at = (type: string, clientX: number) => fireEvent(edge(), new MouseEvent(type, { bubbles: true, button: 0, buttons: 1, clientX }));
  at("pointerdown", 500);
  at("pointermove", 500 + by);
  at("pointerup", 500 + by);
};

afterEach(() => { cleanup(); localStorage.clear(); });

describe("the names' column", () => {
  it("gets wider and narrower by dragging its edge, within limits, also right after one was reached", async () => {
    await editor();
    expect(names()).toBe("180px");
    drag(100);
    expect(names()).toBe("280px");
    drag(-60);
    expect(names()).toBe("220px");
    drag(2_000);
    expect(names()).toBe("400px");
    drag(-100);
    expect(names()).toBe("300px");
    drag(-2_000);
    expect(names()).toBe("140px");
  });

  it("the playhead moves with it", async () => {
    await editor();
    const head = document.querySelector("[data-playhead]") as HTMLElement;
    expect(head.style.left).toBe("180px");
    drag(100);
    expect(head.style.left).toBe("280px");
  });

  it("resizes with the arrow keys", async () => {
    await editor();
    fireEvent.keyDown(edge(), { key: "ArrowRight" });
    expect(names()).toBe("196px");
  });

  it("keeps its width next time, and a saved width that can't be is left out", async () => {
    await editor();
    drag(100);
    cleanup();
    await editor();
    expect(names()).toBe("280px");
    cleanup();
    localStorage.setItem("letsdubit.editor.namesWidth", "9000");
    await editor();
    expect(names()).toBe("180px");
  });

  it("its edge can be seen, stays put while the tracks scroll, and leaves the tracks' first pixels to the lines", () => {
    const css = readFileSync(resolve("client/ui/src/components/app.css"), "utf8");
    const rule = (selector: string) => css.split("\n").find((l) => l.startsWith(`${selector}{`)) ?? "";
    expect(rule(".tl-label")).toContain("width:var(--names)");
    expect(rule(".tl-edge>.splitter")).toContain("background:var(--strong)");
    expect(rule(".tl-edge>.splitter")).toContain("position:sticky");
    expect(rule(".tl-edge>.splitter::after")).toContain("inset:0 0 0 -6px");
  });
});

describe("a name on hover", () => {
  const hover = (text: string, needs: number) => {
    const el = within(tracks()).getByText(text);
    Object.defineProperty(el, "clientWidth", { value: 80, configurable: true });
    Object.defineProperty(el, "scrollWidth", { value: needs, configurable: true });
    fireEvent.pointerEnter(el);
    return el.title;
  };

  it("shows in full when it's cut off, and only then", async () => {
    await editor();
    expect(hover(LONG, 200)).toBe(LONG);
    expect(hover("Bolt", 80)).toBe("");
    // Made wide enough since.
    expect(hover(LONG, 80)).toBe("");
  });
});
