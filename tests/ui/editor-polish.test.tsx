// DUB-63: lines editor and list screens polish (Jakub, 21 Dec 03:40). docs/tasks/editor-polish/design.md.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../../client/ui/src/App";
import type { Project, Script } from "../../client/ui/src/ports";
import { desktop, FakeVideos } from "./fakes/platform";
import { findRows } from "./fakes/rows";

const SCRIPT: Script = {
  characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }, { id: "b", name: "Bolt", colour: "#2FBAA4" }, { id: "q", name: "Quill", colour: "#E5484D" }],
  lines: [
    { id: "a", character: "v", startMs: 1_000, endMs: 2_000, text: "Hold the course." },
    { id: "c", character: "b", startMs: 3_000, endMs: 4_000, text: "Aye." },
  ],
};
const ready = (more: Partial<Project> = {}): Project => ({ id: "p", name: "Pilot", lengthMs: 60_000, editedMs: Date.now(), state: "ready", percent: null, ...more });

async function openEditor() {
  const d = desktop();
  d.projects.rows = [ready()];
  d.projects.scripts.p = structuredClone(SCRIPT);
  render(<App platform={d.platform} />);
  const name = await screen.findByText("Pilot", { selector: "[data-name]" });
  fireEvent.click(within(name.closest(".tr") as HTMLElement).getByRole("button", { name: "Edit Pilot" }));
  await screen.findByLabelText("Pilot video");
  await waitFor(() => expect(within(screen.getByRole("listbox", { name: "Lines" })).queryAllByRole("option")).toHaveLength(2));
  // The editor has asked whether the voices are out of date.
  await waitFor(() => expect(d.projects.voicesAsked).toBeGreaterThan(0));
  return d;
}
const video = () => screen.getByLabelText("Pilot video") as HTMLVideoElement;
const chars = () => within(screen.getByRole("listbox", { name: "Characters" })).getAllByRole("option");

afterEach(() => { cleanup(); localStorage.clear(); });

// "lines editor auto scroll on play should be an option (or non existant at all...)"
describe("Follow playhead", () => {
  const play = (to: number) => {
    const sc = screen.getByLabelText("Timeline tracks");
    Object.defineProperty(sc, "clientWidth", { value: 400, configurable: true });
    act(() => { fireEvent.play(video()); });
    // Playing on, half a second at a time, well past the right edge (40 px a second).
    for (let ms = 500; ms <= to; ms += 500) act(() => { video().currentTime = ms / 1000; fireEvent.timeUpdate(video()); });
    return sc;
  };

  it("is off at first: the timeline stays put while the video plays", async () => {
    await openEditor();
    const box = screen.getByRole("checkbox", { name: "Follow playhead" }) as HTMLInputElement;
    expect(box.checked).toBe(false);
    expect(play(30_000).scrollLeft).toBe(0);
  });

  it("on, the timeline follows the playhead, and it stays on next time", async () => {
    await openEditor();
    fireEvent.click(screen.getByRole("checkbox", { name: "Follow playhead" }));
    expect(play(30_000).scrollLeft).toBeGreaterThan(0);
    expect(localStorage.getItem("letsdubit.editor.follow")).toBe("1");
  });

  it("off, a picked line far away still comes into view", async () => {
    await openEditor();
    const sc = play(500);
    act(() => { video().currentTime = 40; fireEvent.timeUpdate(video()); });
    expect(sc.scrollLeft).toBeGreaterThan(0);
  });

  // DUB-109 (Jakub, 24 Dec): "should focus the playhead immediately without needing the video to play".
  describe("ticked with the video paused", () => {
    const box = () => screen.getByRole("checkbox", { name: "Follow playhead" });
    /** Paused at 30 s, with the timeline scrolled to `left` by hand. */
    const pausedAt30 = (left: number) => {
      const sc = play(500);
      act(() => { fireEvent.pause(video()); });
      act(() => { video().currentTime = 30; fireEvent.timeUpdate(video()); });
      sc.scrollLeft = left;
      fireEvent.scroll(sc);
      return sc;
    };

    it("goes to the playhead at once", async () => {
      await openEditor();
      const sc = pausedAt30(0);
      fireEvent.click(box());
      // 30 s is 1200 px in, at 40 px a second; the 400 px that show start with the 180 px names.
      expect(sc.scrollLeft).toBeGreaterThan(1_000);
      expect(sc.scrollLeft).toBeLessThan(1_200);
    });

    it("stays put when the playhead is already in view", async () => {
      await openEditor();
      const sc = pausedAt30(1_100);
      fireEvent.click(box());
      expect(sc.scrollLeft).toBe(1_100);
    });

    it("unticking it doesn't scroll", async () => {
      await openEditor();
      const sc = pausedAt30(0);
      fireEvent.click(box());
      sc.scrollLeft = 0;
      fireEvent.scroll(sc);
      fireEvent.click(box());
      expect(sc.scrollLeft).toBe(0);
    });
  });
});

// "when selected multiple characters in characters list hide merge with and just say merge selected ({number of characters)"
describe("Merge selected (N) with several characters ticked", () => {
  const tickTwo = () => {
    fireEvent.click(within(chars()[0]).getByRole("checkbox", { name: "Tick Vela" }));
    fireEvent.click(within(chars()[1]).getByRole("checkbox", { name: "Tick Bolt" }));
  };

  it("the list's right-click menu has only Merge selected (2), which merges them", async () => {
    await openEditor();
    tickTwo();
    fireEvent.contextMenu(chars()[1]);
    const menu = screen.getByRole("menu", { name: "Actions for Bolt" });
    expect(within(menu).queryByRole("menuitem", { name: /Merge into/ })).toBeNull();
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Merge selected (2)" }));
    expect(chars()).toHaveLength(2);
  });

  it("the Merge button says Merge selected (2)", async () => {
    await openEditor();
    tickTwo();
    expect(screen.getByRole("button", { name: "Merge selected (2)" }).textContent).toBe("Merge selected (2)");
  });

  it("a timeline lane's menu too", async () => {
    await openEditor();
    tickTwo();
    fireEvent.click(within(screen.getByRole("region", { name: "Timeline" })).getByRole("button", { name: "Actions for Quill" }));
    const menu = screen.getByRole("menu", { name: "Actions for Quill" });
    expect(within(menu).queryByRole("menuitem", { name: /Merge into/ })).toBeNull();
    expect(within(menu).getByRole("menuitem", { name: "Merge selected (2)" })).toBeTruthy();
  });

  it("with one ticked, Merge into stays", async () => {
    await openEditor();
    fireEvent.click(within(chars()[0]).getByRole("checkbox", { name: "Tick Vela" }));
    fireEvent.contextMenu(chars()[1]);
    expect(within(screen.getByRole("menu", { name: "Actions for Bolt" })).getByRole("menuitem", { name: /Merge into/ })).toBeTruthy();
  });
});

// "lines editor - splitter between video and line details"
describe("A bar between the video and the line details", () => {
  it("resizes the video, keeps the size, and the form keeps room", async () => {
    await openEditor();
    const bar = screen.getByRole("separator", { name: "Resize video" });
    const box = bar.previousElementSibling as HTMLElement;
    expect(box.className).toBe("stage-box");
    expect(box.querySelector(".stage video")).not.toBeNull();
    expect(bar.nextElementSibling!.className).toBe("ed-side-body");
    // jsdom reorders min()'s terms, so look for each.
    expect(box.style.height).toMatch(/^min\(.*300px.*\)$/);
    expect(box.style.height).toContain("191px");
    fireEvent.keyDown(bar, { key: "ArrowDown" });
    expect(box.style.height).toContain("316px");
    expect(JSON.parse(localStorage.getItem("letsdubit.editor.sizes")!).vid).toBe(316);
  });

  it("the stylesheet lets the video fill the box", async () => {
    const css = (await import("node:fs")).readFileSync("client/ui/src/components/app.css", "utf8");
    expect(css).toContain(".stage-box>.stage{flex:1 1 0}");
  });
});

// "lines editor - when saving with ctrl+s, pause the video"
describe("Saving pauses the video", () => {
  it("Ctrl+S", async () => {
    const d = await openEditor();
    const pause = vi.spyOn(video(), "pause").mockImplementation(() => undefined);
    act(() => { fireEvent.play(video()); });
    fireEvent.click(within(screen.getByRole("listbox", { name: "Lines" })).getAllByRole("option")[0]);
    fireEvent.change(screen.getByLabelText("Text"), { target: { value: "Changed." } });
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    expect(pause).toHaveBeenCalled();
    await waitFor(() => expect(d.projects.saved).toHaveLength(1));
  });
});

// "block only the editor pane. Do not block whole app. Add loading state in the projects list (it should do this in the background)"
describe("Making the voices covers only the editor and shows in Projects", () => {
  it("covers the editor pane, leaves the sidebar alone, and the Projects row shows it until done", async () => {
    const d = await openEditor();
    act(() => d.projects.voicesAt("p", 30, "split"));
    // It shows once the editor knows the models are here.
    const box = await screen.findByRole("alertdialog", { name: "Making the voices" });
    expect(box.parentElement!.className).toBe("ed-busy");
    expect(box.closest("main.editor")).not.toBeNull();
    // A key in the sidebar goes through.
    const link = screen.getByRole("link", { name: "Projects" });
    const key = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    link.dispatchEvent(key);
    expect(key.defaultPrevented).toBe(false);
    fireEvent.click(link);
    const row = (await screen.findByText("Pilot", { selector: "[data-name]" })).closest(".tr") as HTMLElement;
    // The row listens once its effect has run, which can be just after it's on screen (failed on macOS CI, 21 Dec).
    await waitFor(() => {
      act(() => d.projects.voicesAt("p", 55, "takes"));
      expect(within(row).getByText("Saving each voice…")).toBeTruthy();
    });
    expect(within(row).getByText("55%")).toBeTruthy();
    expect((within(row).getByRole("progressbar", { name: "Saving each voice…" }) as HTMLProgressElement).value).toBe(55);
    expect((within(row).getByRole("button", { name: "Delete Pilot" }) as HTMLButtonElement).disabled).toBe(true);
    act(() => d.projects.remake("p"));
    expect(within(row).queryByRole("progressbar")).toBeNull();
    expect(within(row).queryByText("Saving each voice…")).toBeNull();
  });
});

// "text color of columns in Library/Projects tab is different (e.g. date column)"
describe("Every column but the name has the same colour", () => {
  const cellColour = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8").match(/\n\.tr>\.mono,\.tr>\[data-edited\]\{color:([^}]+)\}/)![1];
  const colours = (row: Element) => [...row.children].slice(1, -1).map((c) => (c as HTMLElement).style.color || (c.matches(".tr>.mono,.tr>[data-edited]") ? cellColour : ""));

  it("Projects", async () => {
    const d = desktop();
    d.projects.rows = [ready({ characters: 2, lines: 5, sizeBytes: 1000 })];
    render(<App platform={d.platform} />);
    const row = (await screen.findByText("Pilot", { selector: "[data-name]" })).closest(".tr")!;
    expect(new Set(colours(row))).toEqual(new Set(["var(--text2)"]));
  });

  it("Library", async () => {
    const d = desktop();
    const videos = new FakeVideos();
    videos.rows = [{ folder: "C:\\V\\Pilot", video: null, project: "Pilot", voices: ["Vela, Ola"], lengthMs: 1000, dubbedMs: Date.now(), sizeBytes: 1000 }];
    render(<App platform={{ ...d.platform, videos }} />);
    fireEvent.click(await screen.findByRole("link", { name: "Library" }));
    const [row] = await findRows();
    expect(new Set(colours(row))).toEqual(new Set(["var(--text2)"]));
  });
});
