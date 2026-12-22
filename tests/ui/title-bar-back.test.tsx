// DUB-28 (Jakub, 17 Dec 01:19): "Make the back button on the top bar wider and hit the edges, like the
// close/minimize/fullscreen icons. Remove back buttons from status bar (only where there was one already.
// Top bar on hover should show where we'd go back".
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import type { Project, Script } from "../../client/ui/src/ports";
import { desktop, FakeMic, FakeTakes, hostingDesktop } from "./fakes/platform";
import { choose, optionsOf } from "./fakes/select";
import { startSolo } from "./fakes/play";

const editable = (): Project => ({ id: "p", name: "Pilot", lengthMs: 30_000, editedMs: Date.now(), state: "ready", percent: null });

const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
const h1 = (name: string) => screen.findByRole("heading", { level: 1, name });
const back = () => screen.getByRole("button", { name: "Back" }) as HTMLButtonElement;
const title = () => document.querySelector(".titlebar-title")!.textContent;
afterEach(cleanup);

describe("Title bar Back (DUB-28)", () => {
  it("is a window-sized button like Minimise, Maximise and Close", async () => {
    render(<App platform={desktop().platform} />);
    await h1("Projects");
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    await h1("Settings");
    expect(back().className).toBe("wc");
    expect(back().getAttribute("style")).toBeNull();
    expect(css).toMatch(/\.wc\{[^}]*width:44px;height:44px[^}]*border-radius:0/);
    // In the zero-width slot it shrank to 26 px in my copy: it mustn't shrink.
    expect(css).toMatch(/\.titlebar-back \.wc,\.titlebar-controls \.wc\{flex-shrink:0\}/);
  });

  it("the logo does nothing when clicked: only the arrow goes back (Jakub, 17 Dec 02:02)", async () => {
    render(<App platform={desktop().platform} />);
    await h1("Projects");
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    await h1("Settings");
    expect(screen.queryByRole("link", { name: "Home" })).toBeNull();
    const logo = document.querySelector(".brand")!;
    expect(logo.closest("a, button")).toBeNull();
    fireEvent.click(logo);
    expect(screen.getByRole("heading", { level: 1, name: "Settings" })).toBeTruthy();
  });

  it("the arrows have their own room, so the title's drag area never lies under them (Jakub, 17 Dec 02:24)", () => {
    // In my copy, pressing the middle of Back landed on the title (a window drag area) overlapping it.
    expect(css).toMatch(/\.titlebar-back\{[^}]*width:220px/);
    expect(css).not.toMatch(/\.titlebar-back\{[^}]*overflow:visible/);
    // The title stays centred in the window.
    expect(css).toMatch(/\.titlebar-controls\{[^}]*width:220px/);
  });

  it("hovering shows where it goes, in the bar and as its tooltip", async () => {
    render(<App platform={desktop().platform} />);
    await h1("Projects");
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    await h1("Settings");
    fireEvent.click(screen.getByRole("link", { name: "Play" }));
    await waitFor(() => expect(back().title).toBe("Back to Settings"));
    const before = title();
    fireEvent.mouseEnter(back());
    expect(title()).toBe("Back to Settings");
    fireEvent.mouseLeave(back());
    expect(title()).toBe(before);
    fireEvent.click(back());
    await h1("Settings");
    await waitFor(() => expect(back().title).toBe("Back to Projects"));
  });
});

const PILOT: Project = { id: "p", name: "Pilot", lengthMs: 30_000, editedMs: Date.now(), state: "ready", percent: null };
const SCRIPT: Script = {
  characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }],
  lines: [{ id: "a", character: "v", startMs: 1_200, endMs: 2_000, text: "Hold the course, Bolt." }],
};

describe("Record's footer back goes (DUB-28)", () => {
  it("no Host a party button in Record's footer; the title bar's Back asks before leaving", async () => {
    const d = desktop();
    const takes = new FakeTakes();
    takes.lines.p = [{ id: "a", startMs: 1_200, endMs: 2_000 }];
    d.projects.rows = [PILOT];
    d.projects.scripts.p = SCRIPT;
    render(<App platform={{ ...d.platform, takes, mic: new FakeMic() }} />);
    await startSolo();
    await choose(() => screen.getByLabelText("Project"), "p");
    const go = await screen.findByRole("button", { name: "Start recording" }) as HTMLButtonElement;
    await waitFor(() => expect(go.disabled).toBe(false));
    fireEvent.click(go);
    await screen.findByRole("navigation", { name: "Your lines" });
    expect(screen.queryByRole("button", { name: "Back to Play" })).toBeNull();
    expect(within(document.querySelector("footer")!).queryByText("Play")).toBeNull();
    await waitFor(() => expect(back().title).toBe("Back to Play"));
    fireEvent.click(back());
    fireEvent.click(within(screen.getByRole("alertdialog", { name: "Stop dubbing?" })).getByRole("button", { name: "Stop dubbing" }));
    await screen.findByRole("button", { name: "Start recording" });
  });
});

describe("The editor's footer back goes (Jakub, 17 Dec 02:02)", () => {
  async function openEditor() {
    const d = desktop();
    d.projects.rows = [editable()];
    render(<App platform={d.platform} />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit Pilot" }));
    await screen.findByLabelText("Pilot video");
    return d;
  }

  it("no Projects button in the editor's footer; the title bar's Back closes the editor", async () => {
    await openEditor();
    expect(within(document.querySelector("footer")!).queryByRole("button", { name: "Projects" })).toBeNull();
    await waitFor(() => expect(back().title).toBe("Back to Projects"));
    fireEvent.click(back());
    await screen.findByRole("button", { name: "Edit Pilot" });
    expect(screen.queryByLabelText("Pilot video")).toBeNull();
  });

  it("no back button in Settings' footer; the title bar's Back goes there (Jakub, 21 Dec: \"we have the navigation buttons\")", async () => {
    render(<App platform={desktop().platform} />);
    await h1("Projects");
    fireEvent.click(screen.getByRole("link", { name: "Library" }));
    await h1("Library");
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    await h1("Settings");
    const footer = document.querySelector("footer")!;
    expect(within(footer).queryByRole("button", { name: "Library" })).toBeNull();
    expect(within(footer).getAllByRole("button").map((b) => b.textContent)).toEqual(["Save"]);
    await waitFor(() => expect(back().title).toBe("Back to Library"));
    fireEvent.click(back());
    await h1("Library");
  });

  it("with unsaved changes Back asks first; Keep editing stays in the editor", async () => {
    await openEditor();
    fireEvent.click(await screen.findByRole("button", { name: "Add character" }));
    await waitFor(() => expect(back().title).toBe("Back to Projects"));
    fireEvent.click(back());
    fireEvent.click(within(screen.getByRole("alertdialog", { name: "Leave without saving?" })).getByRole("button", { name: "Keep editing" }));
    expect(screen.getByLabelText("Pilot video")).toBeTruthy();
    fireEvent.click(back());
    fireEvent.click(within(screen.getByRole("alertdialog", { name: "Leave without saving?" })).getByRole("button", { name: /Leave/ }));
    await screen.findByRole("button", { name: "Edit Pilot" });
  });
});

// "Can you test the top bar back button on every screen and also add forward button?" (Jakub, 17 Dec 02:08)
describe("Back and Forward through every screen (Jakub, 17 Dec 02:08)", () => {
  const fwd = () => screen.getByRole("button", { name: "Forward" }) as HTMLButtonElement;
  const here = () => document.querySelector('nav a[aria-current="page"]')?.getAttribute("aria-label") ?? document.querySelector('nav a[aria-current="page"]')?.textContent;

  it("Forward is a window-sized button after Back, off until you go back, and says where it goes", async () => {
    render(<App platform={desktop().platform} />);
    await h1("Projects");
    expect((screen.getByRole("button", { name: "Forward" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    await h1("Settings");
    expect((screen.getByRole("button", { name: "Forward" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(back());
    await h1("Projects");
    await waitFor(() => expect(fwd().title).toBe("Forward to Settings"));
    expect(fwd().className).toBe("wc");
    // Beside Back (no Back on the first view).
    expect(fwd().parentElement!.className).toBe("titlebar-back");
    fireEvent.mouseEnter(fwd());
    expect(title()).toBe("Forward to Settings");
    fireEvent.mouseLeave(fwd());
    fireEvent.click(fwd());
    await h1("Settings");
    await waitFor(() => expect((screen.getByRole("button", { name: "Forward" }) as HTMLButtonElement).disabled).toBe(true));
  });

  it("Back and Forward are always side by side, like a browser's; off when there's nowhere to go (Jakub, 17 Dec 02:17)", async () => {
    render(<App platform={desktop().platform} />);
    await h1("Projects");
    const pair = () => [...document.querySelectorAll(".titlebar-back button")].map((b) => `${b.getAttribute("aria-label")}${(b as HTMLButtonElement).disabled ? " off" : ""}`);
    expect(pair()).toEqual(["Back off", "Forward off"]);
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    await h1("Settings");
    await waitFor(() => expect(pair()).toEqual(["Back", "Forward off"]));
    fireEvent.click(back());
    await h1("Projects");
    await waitFor(() => expect(pair()).toEqual(["Back off", "Forward"]));
    expect(css).toMatch(/\.wc:disabled\{[^}]*cursor:default/);
  });

  it("going somewhere new after Back drops Forward", async () => {
    render(<App platform={desktop().platform} />);
    await h1("Projects");
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    await h1("Settings");
    fireEvent.click(back());
    await h1("Projects");
    await waitFor(() => expect(fwd()).toBeTruthy());
    fireEvent.click(screen.getByRole("link", { name: "Play" }));
    await h1("Play");
    await waitFor(() => expect((screen.getByRole("button", { name: "Forward" }) as HTMLButtonElement).disabled).toBe(true));
  });

  it("walks back through every screen and forward again", async () => {
    const d = hostingDesktop();
    await d.server.start(6767); // Local server is there only while it runs (DUB-50).
    d.projects.rows = [editable()];
    render(<App platform={d.platform} />);
    await h1("Projects");
    // Projects, the editor, Dubbed videos, Play (Host and Join are cards there since DUB-36), Local server, Settings.
    const steps: [string, () => Promise<unknown>, () => void][] = [
      ["editor", () => screen.findByLabelText("Pilot video"), () => fireEvent.click(screen.getByRole("button", { name: "Edit Pilot" }))],
      ["Library", () => h1("Library"), () => fireEvent.click(screen.getByRole("link", { name: "Library" }))],
      ["Play", () => h1("Play"), () => fireEvent.click(screen.getByRole("link", { name: "Play" }))],
      ["Local server", () => h1("Local server"), () => fireEvent.click(screen.getByRole("link", { name: "Local server" }))],
      ["Settings", () => h1("Settings"), () => fireEvent.click(screen.getByRole("link", { name: "Settings" }))],
    ];
    await screen.findByRole("button", { name: "Edit Pilot" });
    for (const [, shown, open] of steps) { open(); await shown(); }
    const names = ["Projects", "Pilot", "Library", "Play", "Local server"];
    // Back from Settings to Projects, one screen at a time, each saying where it goes.
    for (let i = steps.length - 1; i >= 0; i--) {
      await waitFor(() => expect(back().title).toBe(`Back to ${names[i]}`));
      fireEvent.click(back());
      if (i === 0) await h1("Projects"); else await steps[i - 1][1]();
    }
    await waitFor(() => expect((screen.getByRole("button", { name: "Back" }) as HTMLButtonElement).disabled).toBe(true));
    // And Forward all the way again.
    for (const [name, shown] of steps) {
      await waitFor(() => expect(fwd().title).toBe(`Forward to ${name === "editor" ? "Pilot" : name}`));
      fireEvent.click(fwd());
      await shown();
    }
    await waitFor(() => expect((screen.getByRole("button", { name: "Forward" }) as HTMLButtonElement).disabled).toBe(true));
    void here;
  });
});

// Found walking every screen in my copy (17 Dec 02:08 check).
describe("Back and Forward edge cases (DUB-28)", () => {
  it("in React's StrictMode (the dev app) the first view has no Back", async () => {
    const { StrictMode } = await import("react");
    render(<StrictMode><App platform={desktop().platform} /></StrictMode>);
    await h1("Projects");
    expect((screen.getByRole("button", { name: "Back" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    await h1("Settings");
    fireEvent.click(back());
    await h1("Projects");
    await waitFor(() => expect((screen.getByRole("button", { name: "Back" }) as HTMLButtonElement).disabled).toBe(true));
  });

  it("after leaving Record, Forward doesn't offer the empty Record screen", async () => {
    const d = desktop();
    const takes = new FakeTakes();
    takes.lines.p = [{ id: "a", startMs: 1_200, endMs: 2_000 }];
    d.projects.rows = [PILOT];
    d.projects.scripts.p = SCRIPT;
    render(<App platform={{ ...d.platform, takes, mic: new FakeMic() }} />);
    await startSolo();
    await choose(() => screen.getByLabelText("Project"), "p");
    const go = await screen.findByRole("button", { name: "Start recording" }) as HTMLButtonElement;
    await waitFor(() => expect(go.disabled).toBe(false));
    fireEvent.click(go);
    await screen.findByRole("navigation", { name: "Your lines" });
    await waitFor(() => expect(back().title).toBe("Back to Play"));
    fireEvent.click(back());
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Stop dubbing" }));
    await screen.findByRole("button", { name: "Start recording" });
    await new Promise((r) => setTimeout(r, 50));
    expect((screen.getByRole("button", { name: "Forward" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
