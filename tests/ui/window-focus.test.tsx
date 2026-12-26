// DUB-183. React runs an ordinary effect a moment after its draw is on the screen. In that moment a window that had just
// opened didn't have the focus yet, so a key went to what is under it.
import { globSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { desktop } from "./fakes/platform";

const src = resolve(__dirname, "../../client/ui/src");
const react = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
afterEach(() => { react.IS_REACT_ACT_ENVIRONMENT = true; });

/** From here on React draws as it does in the app, and `then` runs in the moment after the draw that shows `find`. */
function inThatMoment<T>(find: () => T | null, then: (found: T) => void) {
  react.IS_REACT_ACT_ENVIRONMENT = false;
  return new Promise<void>((done) => {
    const look = new MutationObserver(() => {
      const found = find();
      if (!found) return;
      look.disconnect();
      then(found);
      done();
    });
    look.observe(document.body, { childList: true, subtree: true, attributes: true });
  });
}

describe("in the moment after a draw", () => {
  it("a window that opens by itself has the focus", async () => {
    const d = desktop();
    d.projects.rows = [{ id: "p", name: "Pilot", lengthMs: 20_000, editedMs: Date.now(), state: "ready", percent: null, needsVoices: true }];
    render(<App platform={d.platform} />);
    const edit = await screen.findByRole("button", { name: "Edit Pilot" });
    let focused = false;
    const opened = inThatMoment(() => screen.queryByRole("button", { name: "Not now" }), (button) => { focused = document.activeElement === button; });
    edit.click();
    await opened;
    expect(focused).toBe(true);
  });

  it("no window takes the focus late (source rule)", () => {
    const windows = [...globSync(`${src}/**/*Dialog.tsx`), `${src}/components/AskVoices.tsx`];
    expect(windows.length).toBeGreaterThan(8);
    expect(windows.filter((f) => /\buseEffect\([^\n]*\.focus\(\)/.test(readFileSync(f, "utf8")))).toEqual([]);
  });
});
