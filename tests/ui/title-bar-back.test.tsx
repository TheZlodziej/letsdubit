// DUB-28 (Jakub, 17 Dec 01:19): "Make the back button on the top bar wider and hit the edges, like the
// close/minimize/fullscreen icons. Remove back buttons from status bar (only where there was one already.
// Top bar on hover should show where we'd go back".
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../client/ui/src/App";
import type { Project, Script } from "../../client/ui/src/ports";
import { desktop, FakeMic, FakeTakes } from "./fakes/platform";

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
    expect(css).toMatch(/\.wc\{[^}]*width:44px;height:36px[^}]*border-radius:0/);
    // In the zero-width slot it shrank to 26 px in my copy: it mustn't shrink.
    expect(css).toMatch(/\.titlebar-back \.wc\{[^}]*flex-shrink:0/);
  });

  it("the logo does nothing when clicked: only the arrow goes back (Jakub, 17 Dec 02:02)", async () => {
    render(<App platform={desktop().platform} />);
    await h1("Projects");
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    await h1("Settings");
    expect(screen.queryByRole("link", { name: "Home" })).toBeNull();
    const logo = document.querySelector(".titlebar-home")!;
    expect(logo.tagName).toBe("SPAN");
    fireEvent.click(logo);
    expect(screen.getByRole("heading", { level: 1, name: "Settings" })).toBeTruthy();
  });

  it("hovering shows where it goes, in the bar and as its tooltip", async () => {
    render(<App platform={desktop().platform} />);
    await h1("Projects");
    fireEvent.click(screen.getByRole("link", { name: "Settings" }));
    await h1("Settings");
    fireEvent.click(screen.getByRole("link", { name: "Join a party" }));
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
    fireEvent.click(await screen.findByRole("link", { name: "Host a party" }));
    await screen.findByRole("option", { name: "Pilot" });
    fireEvent.change(screen.getByLabelText("Project"), { target: { value: "p" } });
    const go = await screen.findByRole("button", { name: "Start recording" }) as HTMLButtonElement;
    await waitFor(() => expect(go.disabled).toBe(false));
    fireEvent.click(go);
    await screen.findByRole("navigation", { name: "Your lines" });
    expect(screen.queryByRole("button", { name: "Back to Host a party" })).toBeNull();
    expect(within(document.querySelector("footer")!).queryByText("Host a party")).toBeNull();
    await waitFor(() => expect(back().title).toBe("Back to Host a party"));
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
