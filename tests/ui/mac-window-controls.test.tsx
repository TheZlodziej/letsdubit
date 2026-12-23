// DUB-91, Jakub, 23 Dec: "native window controls in macos". The system draws close, minimise and zoom, top left.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import { desktop, FakeMacWindow, JAKUB } from "./fakes/platform";

const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
const DRAWN = ["Minimise", "Maximise", "Close"];

function mac(profile: typeof JAKUB | null = JAKUB) {
  const d = desktop(profile);
  const window = new FakeMacWindow();
  return { ...d, window, platform: { ...d.platform, window } };
}

async function unsavedSettings() {
  const d = mac();
  render(<App platform={d.platform} />);
  fireEvent.click(await screen.findByRole("link", { name: "Settings" }));
  fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Kuba" } });
  return d;
}

describe("The window's buttons on a Mac", () => {
  it("are the system's: the app draws none, and leaves room for them", async () => {
    render(<App platform={mac().platform} />);
    await screen.findByRole("heading", { name: "Projects" });
    for (const name of DRAWN) expect(screen.queryByRole("button", { name }), name).toBeNull();
    expect(document.querySelector(".app")!.hasAttribute("data-system-buttons")).toBe(true);
    // The bar keeps the desktop app's look, not the browser's.
    expect(document.querySelector(".titlebar")!.hasAttribute("data-web")).toBe(false);
  });

  it("are the system's in setup too", async () => {
    render(<App platform={mac(null).platform} />);
    await screen.findByRole("heading", { name: "Set up Let’s dub it!" });
    for (const name of DRAWN) expect(screen.queryByRole("button", { name }), name).toBeNull();
    expect(document.querySelector(".app")!.hasAttribute("data-system-buttons")).toBe(true);
  });

  it("are still drawn on Windows and Linux, with no room left on the left", async () => {
    render(<App platform={desktop().platform} />);
    for (const name of DRAWN) expect(await screen.findByRole("button", { name }), name).toBeTruthy();
    expect(document.querySelector(".app")!.hasAttribute("data-system-buttons")).toBe(false);
  });

  it("don't cover the logo: a strip over the sidebar, a wider collapsed sidebar, and room in setup's bar", () => {
    expect(css).toMatch(/\[data-system-buttons\] \.brand\{[^}]*padding-top:\d+px/);
    expect(Number(css.match(/\[data-system-buttons\] \.sidebar\[data-rail\]\{[^}]*width:(\d+)px/)![1])).toBeGreaterThanOrEqual(80);
    expect(Number(css.match(/\[data-system-buttons\] \.titlebar-brand\{[^}]*padding-left:(\d+)px/)![1])).toBeGreaterThanOrEqual(76);
  });
});

// Jakub, 23 Dec 15:04: "the expand buttons should also be on the top next to navigation buttons on macos".
describe("The sidebar's button on a Mac", () => {
  const inBar = () => [...document.querySelectorAll(".titlebar-back button")].map((b) => b.getAttribute("aria-label"));

  it("is in the top bar, before Back and Forward, whether the sidebar is open or collapsed", async () => {
    render(<App platform={mac().platform} />);
    fireEvent.click(await screen.findByRole("button", { name: "Collapse sidebar" }));
    expect(inBar()).toEqual(["Expand sidebar", "Back", "Forward"]);
    expect(document.querySelector(".sidebar")!.hasAttribute("data-rail")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Expand sidebar" }));
    expect(inBar()).toEqual(["Collapse sidebar", "Back", "Forward"]);
    expect(document.querySelector(".sidebar")!.hasAttribute("data-rail")).toBe(false);
  });

  it("stays in the sidebar on Windows and Linux", async () => {
    render(<App platform={desktop().platform} />);
    const button = await screen.findByRole("button", { name: "Collapse sidebar" });
    expect(button.closest(".sidebar")).toBeTruthy();
    expect(inBar()).toEqual(["Back", "Forward"]);
  });

  it("isn't lit like an open menu's button while the sidebar is open", () => {
    expect(css).toContain('.titlebar-back .wc[aria-expanded="true"]:not(:hover){color:var(--text2)}');
  });
});

describe("Closing a Mac window with the system's button or ⌘W", () => {
  it("isn't held while nothing would be lost", async () => {
    const d = mac();
    render(<App platform={d.platform} />);
    await screen.findByRole("heading", { name: "Projects" });
    expect(d.window.held).toBeNull();
  });

  it("asks first with unsaved changes; Keep editing stays", async () => {
    const d = await unsavedSettings();
    act(() => d.window.held!());
    fireEvent.click(await screen.findByRole("button", { name: "Keep editing" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(d.window.calls).toEqual([]);
    expect(d.window.held).not.toBeNull();
  });

  it("closes on Leave without saving", async () => {
    const d = await unsavedSettings();
    act(() => d.window.held!());
    fireEvent.click(await screen.findByRole("button", { name: "Leave without saving" }));
    expect(d.window.calls).toEqual(["close"]);
  });
});
