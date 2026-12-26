// Jakub, 16 Dec: "the app should be called "Let's dub it!" since letsdubit is already a game that exist.
// Rename every mention of letsdubit to "Let's dub it!"".
import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { desktop } from "./fakes/platform";

const file = (p: string) => readFileSync(resolve(__dirname, "../..", p), "utf8");

describe("The app is called Let's dub it! (Jakub, 16 Dec)", () => {
  it("the first launch screen and the window say Let's dub it!", async () => {
    const d = desktop(null);
    const { container } = render(<App platform={d.platform} />);
    expect(await screen.findByRole("heading", { name: "Set up Let's dub it!" })).toBeTruthy();
    expect(container.textContent).not.toMatch(/dub ?party/i);
    const conf = JSON.parse(file("client/desktop/src-tauri/tauri.conf.json"));
    // DUB-23: Windows showed the exe as "Let\\'s dub it!" (Tauri escapes a straight
    // apostrophe badly there), so the product name uses the typographic one.
    expect(conf.productName).toBe("Let\u2019s dub it!");
    expect(conf.app.windows[0].title).toBe("Let's dub it!");
    for (const html of ["client/desktop/index.html", "client/web/index.html"]) expect(file(html)).toContain("<title>Let's dub it!</title>");
  });

  it("once set up, the sidebar's name is Let's dub it!", async () => {
    const d = desktop();
    render(<App platform={d.platform} />);
    await screen.findByRole("navigation", { name: "App" });
    expect(document.querySelector(".brand")!.textContent).toMatch(/Let['']s dub it!/);
  });
});
