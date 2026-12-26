import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../../client/ui/src/App";
import { Field } from "../../client/ui/src/components/Field";
import { holdCursor } from "../../client/ui/src/components/holdCursor";
import { NameResize } from "../../client/ui/src/components/NameColumn";
import { Splitter } from "../../client/ui/src/features/editor/Splitter";
import { refuseFiles } from "../../client/ui/src/adapters/browser/refuseFiles";
import { desktop } from "./fakes/platform";

// Jakub, 26 Dec: "We want to improve cursor icons" (DUB-171).
const css = readFileSync("client/ui/src/components/app.css", "utf8");
const held = () => (document.documentElement.hasAttribute("data-dragging") ? document.documentElement.style.getPropertyValue("--drag-cursor") : null);

afterEach(() => { cleanup(); fireEvent.pointerUp(window); });

/** The cursor the stylesheet gives an element, as a browser would pick it. */
function cursorOf(html: string, pick: string) {
  const style = document.createElement("style");
  // Only the rules about cursors: jsdom can't read all of the rest.
  style.textContent = (css.replace(/\/\*[\s\S]*?\*\//g, "").match(/[^{}]+\{[^{}]*cursor:[^{}]*\}/g) ?? [])
    .filter((r) => !r.includes("::")).map((r) => `${r.slice(0, r.indexOf("{"))}{cursor:${/cursor:([^;}]+)/.exec(r)![1]}}`).join("\n");
  document.head.append(style);
  const app = document.createElement("div");
  app.className = "app";
  app.innerHTML = html;
  document.body.append(app);
  try {
    // jsdom doesn't pass cursor down from parents.
    for (let el = app.querySelector(pick); el; el = el.parentElement) {
      const c = getComputedStyle(el).cursor;
      if (c && c !== "auto") return c;
    }
    return "auto";
  } finally { app.remove(); style.remove(); }
}

describe("each thing's cursor, by what it is", () => {
  it.each([
    ["a button with any class", "<button class='brand-new'>x</button>", "button", "pointer"],
    ["a button that is off", "<button class='btn' disabled>x</button>", "button", "default"],
    ["a menu item that is off", "<button class='mi' role='menuitem' disabled>x</button>", "button", "default"],
    ["an option that can't be picked", "<button class='mi' role='option' disabled>x</button>", "button", "not-allowed"],
    ["Download with nothing to download", "<div class='result-dl off'><button class='btn' disabled>x</button></div>", "button", "not-allowed"],
    ["a link", "<a href='#x'>x</a>", "a", "pointer"],
    ["a sidebar item that is off", "<a href='#x' class='sbi' aria-disabled='true'>x</a>", "a", "default"],
    ["a text field", "<input class='fld'>", "input", "text"],
    ["a text field that is off", "<input class='fld' disabled>", "input", "default"],
    ["a big text field", "<textarea class='fld'></textarea>", "textarea", "text"],
    ["a tick", "<input type='checkbox'>", "input", "pointer"],
    ["a tick that is off", "<input type='checkbox' disabled>", "input", "default"],
    ["a slider", "<input type='range'>", "input", "pointer"],
    ["a tick's words", "<label class='brand-new'><input type='checkbox'><b>x</b></label>", "b", "pointer"],
    ["the words of a tick that is off", "<label><input type='checkbox' disabled><b>x</b></label>", "b", "default"],
    ["words", "<p>x</p>", "p", "default"],
    ["a row only a double-click opens", "<div class='tr' data-open><b>x</b></div>", "b", "default"],
    ["a button in such a row", "<div class='tr' data-open><button>x</button></div>", "button", "pointer"],
    ["a row a click picks", "<div class='ed-row'><b>x</b></div>", "b", "pointer"],
    ["a bar between two side by side", "<div class='splitter'></div>", "div.splitter", "ew-resize"],
    ["a bar between one over the other", "<div class='splitter h'></div>", "div.splitter", "ns-resize"],
    ["the Name column's edge", "<span class='col-resize'></span>", "span", "ew-resize"],
    ["a line on the timeline", "<button class='tl-block'></button>", "button", "move"],
    ["messages that don't fit", "<div class='footer-status' data-more='mid'></div>", ".footer-status", "grab"],
    ["Record's tracks", "<div class='rec-tracks'><div class='rec-trk'><div class='ar'></div></div></div>", ".ar", "pointer"],
    ["Record's tracks while recording", "<div class='rec-tracks' data-busy><div class='rec-trk'><div class='ar'></div></div></div>", ".ar", "default"],
  ])("%s", (_, html, pick, cursor) => expect(cursorOf(html, pick)).toBe(cursor));

  it("a field's icon and edge, which a press takes to its text", () => {
    const { container, rerender } = render(<Field lead="search" aria-label="Find" defaultValue="" />);
    expect(cursorOf(container.innerHTML, ".fld-lead")).toBe("text");
    rerender(<Field lead="search" aria-label="Find" defaultValue="" disabled />);
    expect(cursorOf(container.innerHTML, ".fld-lead")).toBe("default");
  });
});

describe("while something is dragged", () => {
  it("its cursor is everywhere, over what each thing has", () => {
    expect(css).toMatch(/\[data-dragging\],\[data-dragging\] \*,\[data-dragging\] \*::before,\[data-dragging\] \*::after\{cursor:var\(--drag-cursor\)!important\}/);
  });

  it.each(["pointerUp", "pointerCancel", "blur"] as const)("until %s", (end) => {
    holdCursor("grabbing");
    expect(held()).toBe("grabbing");
    fireEvent[end](window);
    expect(held()).toBeNull();
  });

  it("not when the press takes the focus from a field", () => {
    const { container } = render(<input />);
    holdCursor("ns-resize");
    fireEvent.blur(container.querySelector("input")!);
    expect(held()).toBe("ns-resize");
  });

  // Jakub, 26 Dec: "drag and drop shouold probably have cursor move" (DUB-179).
  it("a line on the timeline has the move cursor, and its ends ↔", async () => {
    const d = desktop();
    d.projects.rows = [{ id: "p", name: "Pilot", lengthMs: 33_000, editedMs: Date.now(), state: "ready", percent: null }];
    d.projects.scripts.p = { characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }], lines: [{ id: "a", character: "v", startMs: 2_000, endMs: 5_000, text: "Early." }] };
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit Pilot" }));
    const line = await waitFor(() => { const el = document.querySelector(".tl-block"); expect(el).toBeTruthy(); return el as HTMLElement; });
    line.getBoundingClientRect = () => ({ left: 100, right: 220, top: 0, bottom: 26, width: 120, height: 26, x: 100, y: 0, toJSON() {} });
    for (const [x, cursor] of [[160, "move"], [101, "ew-resize"], [219, "ew-resize"]] as const) {
      fireEvent(line, new MouseEvent("pointerdown", { bubbles: true, clientX: x, button: 0, buttons: 1 }));
      expect(held()).toBe(cursor);
      fireEvent.pointerUp(window);
      expect(held()).toBeNull();
    }
  });

  it("a button let go outside the window ends it too, once the mouse is back", () => {
    holdCursor("grabbing");
    fireEvent(window, new MouseEvent("pointermove", { buttons: 1 }));
    expect(held()).toBe("grabbing");
    fireEvent(window, new MouseEvent("pointermove", { buttons: 0 }));
    expect(held()).toBeNull();
  });

  it("the bars and the Name column's edge hold theirs", () => {
    render(<><Splitter label="Wide" axis="x" value={1} min={0} max={9} onChange={vi.fn()} /><Splitter label="High" axis="y" value={1} min={0} max={9} onChange={vi.fn()} /><span><NameResize value={200} onChange={vi.fn()} /></span></>);
    for (const [name, cursor] of [["Wide", "ew-resize"], ["High", "ns-resize"], ["Resize the Name column", "ew-resize"]]) {
      fireEvent.pointerDown(screen.getByRole("separator", { name }));
      expect(held()).toBe(cursor);
      fireEvent.pointerUp(window);
      expect(held()).toBeNull();
    }
  });
});

describe("files over the browser player's page", () => {
  const over = (types: string[]) => {
    const e = Object.assign(new Event("dragover", { bubbles: true, cancelable: true }), { dataTransfer: { types, dropEffect: "copy" } });
    document.body.dispatchEvent(e);
    return [e.defaultPrevented, e.dataTransfer.dropEffect];
  };
  it("are refused, but not text dragged into a field", () => {
    const stop = refuseFiles();
    expect(over(["Files"])).toEqual([true, "none"]);
    expect(over(["text/plain"])).toEqual([false, "copy"]);
    stop();
    expect(over(["Files"])).toEqual([false, "copy"]);
  });
});
