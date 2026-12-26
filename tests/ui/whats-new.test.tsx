// DUB-146 (Jakub, 25 Dec): "add changelogs/custom message (from github description probably?) when the new version is released".
// Update available shows the release's description, as plain text.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { newsBlocks } from "../../client/ui/src/components/newsBlocks";
import { updatingDesktop } from "./fakes/platform";

const OFFER = { version: "0.1.58", current: "0.1.52", page: "https://github.com/thezlodziej/letsdubit/releases/tag/desktop-dev" };
const open = async (news?: string) => {
  const d = updatingDesktop({ ...OFFER, news });
  render(<App platform={d.platform} />);
  return { ...d, dialog: await screen.findByRole("alertdialog", { name: "Update available" }) };
};
const news = (dialog: HTMLElement) => within(dialog).queryByRole("region", { name: "What's new" });
const texts = (markdown: string) => newsBlocks(markdown).map((b) => [b.kind, b.words.map((w) => w.text).join("")]);
afterEach(cleanup);

describe("What's new in Update available (DUB-146)", () => {
  it("shows the text under the version, also while downloading", async () => {
    const { dialog, updates } = await open("Happy holidays!\n\n- **Countdown** beeps\n- Steadier voices");
    expect(dialog.textContent).toContain("Let's dub it! 0.1.58 is out and you have 0.1.52.");
    expect([...news(dialog)!.children].map((e) => e.textContent)).toEqual(["Happy holidays!", "Countdown beeps", "Steadier voices"]);
    expect(news(dialog)!.querySelector("b")!.textContent).toBe("Countdown");
    fireEvent.click(within(dialog).getByRole("button", { name: "Update and restart" }));
    act(() => updates.step(42));
    expect(news(dialog)).not.toBeNull();
    expect(dialog.textContent).toContain("Downloading…");
  });

  it("is not there without a text, or with nothing to read in it", async () => {
    expect(news((await open()).dialog)).toBeNull();
    cleanup();
    expect(news((await open("![](https://example.net/a.png)\n\n<br>")).dialog)).toBeNull();
  });

  it("goes away when the update fails, so the reason is what you see", async () => {
    const { dialog, updates } = await open("- Beeps");
    fireEvent.click(within(dialog).getByRole("button", { name: "Update and restart" }));
    await act(async () => updates.fail("no network"));
    expect(dialog.textContent).toContain("Failed to update because an unexpected error happened (no network).");
    expect(news(dialog)).toBeNull();
  });

  it("is there again when the update is opened from under the bell", async () => {
    const { dialog } = await open("- Beeps");
    fireEvent.click(within(dialog).getByRole("button", { name: "Later" }));
    fireEvent.click(screen.getByRole("button", { name: /^Notifications/ }));
    fireEvent.click(screen.getByRole("button", { name: "Update" }));
    expect(news(await screen.findByRole("alertdialog", { name: "Update available" }))!.textContent).toBe("Beeps");
  });

  it("can't bring in HTML, pictures or links", async () => {
    const { dialog } = await open([
      "<img src=x onerror=alert(1)><script>alert(2)</script>",
      "[Click me](javascript:alert(3)) or [here](https://example.net)",
      "![x](https://example.net/track.png) &lt;b&gt; <a href='https://example.net'>there</a>",
      "<<b>script>alert(4)<</b>/script>",
    ].join("\n\n"));
    const box = news(dialog)!;
    expect(box.querySelectorAll("a,img,script,button,iframe,[href],[src],[onerror]")).toHaveLength(0);
    expect(box.textContent).toContain("Click me or here");
    expect(box.textContent).not.toContain("javascript:");
    expect(box.textContent).not.toContain("example.net");
  });

  it("a long one scrolls by itself, so the buttons stay in view", async () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    const rule = css.match(/^\.news\{([^}]*)\}/m)![1];
    expect(rule).toMatch(/max-height:min\(240px,calc\(100vh - 360px\)\)/);
    expect(rule).toContain("overflow-y:auto");
    expect(news((await open("- Beeps")).dialog)!.tabIndex).toBe(0);
  });
});

describe("Reading the description's Markdown (DUB-146)", () => {
  it("knows headings, lists, paragraphs and new lines", () => {
    expect(texts("## Recording\r\n1. Beeps\r\n* Takes\r\n  come back\r\n\r\nOne\r\nTwo\r\n\r\n---\r\n\r\n> Three")).toEqual([
      ["heading", "Recording"], ["item", "Beeps"], ["item", "Takes\ncome back"], ["text", "One\nTwo"], ["text", "Three"],
    ]);
  });

  it("drops the marks of bold, italics and code, and only those", () => {
    expect(texts("**Bold**, *slanted*, _too_, __strong__ and `Ctrl+S`")).toEqual([["text", "Bold, slanted, too, strong and Ctrl+S"]]);
    expect(texts("my_file_name.dubit, 2 * 3 * 4, I <3 you")).toEqual([["text", "my_file_name.dubit, 2 * 3 * 4, I <3 you"]]);
  });
});
