// DUB-124: making and managing projects.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../client/ui/src/App";
import { Menu } from "../../client/ui/src/components/Menu";
import { onTheWay } from "../../client/ui/src/components/useSubmenu";
import type { DubbedVideo, Project } from "../../client/ui/src/ports";
import { desktop, FakeVideos, playDesktop } from "./fakes/platform";
import { hostParty } from "./fakes/play";
import { choose } from "./fakes/select";

afterEach(cleanup);

const PILOT: Project = { id: "a", name: "Pilot", lengthMs: 60_000, editedMs: 1, state: "ready", percent: null };
const nav = (name: string) => fireEvent.click(within(screen.getByRole("navigation")).getByRole("link", { name }));
const row = async (name: string) => (await screen.findByText(name, { selector: "[data-name]" })).closest(".tr") as HTMLElement;
const editorOpen = () => screen.queryByRole("listbox", { name: "Lines" }) !== null;
const script = (text: string) => ({ characters: [], lines: [{ id: "1", character: null, startMs: 0, endMs: 1000, text }] });

// Jakub, 25 Dec: "you can use triangle/trapezoid method for that menus (all of them) instead of increasing the visible
// size. that way its snappy and still works as intended".
describe("The mouse reaches a submenu over the items in between", () => {
  const rect = (left: number, top: number, width: number, height: number) =>
    ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {} }) as DOMRect;
  let side: "right" | "left";
  beforeEach(() => {
    side = "right";
    vi.useFakeTimers();
    // jsdom's pointer events have no place.
    vi.stubGlobal("PointerEvent", MouseEvent);
    // The menu is at 200 to 410, its items 34 high from 100; the submenu starts at the first item.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("submenu") ? rect(side === "right" ? 412 : 40, 95, 158, 110) : rect(200, 100, 210, 110);
    });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  const open = () => {
    const sub = (name: string) => ({ label: name, icon: "merge" as const, items: ["One", "Two", "Three"].map((n) => ({ label: `${name} ${n}`, icon: "merge" as const })) });
    render(<Menu label="Actions" at={{ x: 200, y: 100 }} onClose={() => {}} items={[sub("Regenerate"), sub("Merge into"), { label: "Reveal", icon: "folder" }]} />);
    const item = (name: string) => screen.getByRole("menuitem", { name }).parentElement!;
    const enter = (name: string, clientX: number, clientY: number) => fireEvent.pointerEnter(item(name), { clientX, clientY });
    const move = (name: string, clientX: number, clientY: number) => fireEvent.pointerMove(item(name), { clientX, clientY });
    return { item, enter, move };
  };
  const shown = () => screen.getAllByRole("menu").slice(1).map((m) => m.getAttribute("aria-label"));

  it("it stays open while the mouse heads for it, and what it crosses doesn't light up", () => {
    const { item, enter, move } = open();
    enter("Regenerate", 300, 110);
    move("Regenerate", 330, 130);
    enter("Merge into", 345, 138);
    move("Merge into", 375, 150);
    expect(shown()).toEqual(["Regenerate"]);
    expect(item("Merge into").parentElement!.dataset.crossing).toBe("true");
    enter("Reveal", 400, 170);
    expect(shown()).toEqual(["Regenerate"]);
    // In it, it stays, however long.
    fireEvent.pointerEnter(screen.getByRole("menuitem", { name: "Regenerate Three" }).parentElement!, { clientX: 420, clientY: 175 });
    act(() => void vi.advanceTimersByTime(5000));
    expect(shown()).toEqual(["Regenerate"]);
    expect(item("Merge into").parentElement!.dataset.crossing).toBeUndefined();
  });

  it("the same to a submenu on the left", () => {
    side = "left";
    const { enter, move } = open();
    enter("Regenerate", 300, 110);
    move("Regenerate", 280, 130);
    enter("Merge into", 262, 138);
    move("Merge into", 230, 150);
    expect(shown()).toEqual(["Regenerate"]);
  });

  it("straight down, or back, the next item takes over at once", () => {
    const { enter, move } = open();
    enter("Regenerate", 300, 110);
    move("Regenerate", 300, 130);
    enter("Merge into", 300, 140);
    expect(shown()).toEqual(["Merge into"]);
    move("Merge into", 330, 150);
    enter("Regenerate", 330, 130);
    expect(shown()).toEqual(["Regenerate"]);
    enter("Merge into", 350, 140);
    move("Merge into", 380, 150);
    expect(shown()).toEqual(["Regenerate"]);
    move("Merge into", 360, 150);
    expect(shown()).toEqual(["Merge into"]);
  });

  it("an item the mouse rests on takes over", () => {
    const { enter } = open();
    enter("Regenerate", 330, 130);
    enter("Merge into", 350, 140);
    act(() => void vi.advanceTimersByTime(200));
    expect(shown()).toEqual(["Regenerate"]);
    act(() => void vi.advanceTimersByTime(100));
    expect(shown()).toEqual(["Merge into"]);
  });

  it("the triangle goes from the mouse to the two near corners", () => {
    const box = rect(400, 100, 150, 200);
    const from = { x: 300, y: 110 };
    expect([[350, 110], [390, 280], [390, 102]].map(([x, y]) => onTheWay(from, { x, y }, box))).toEqual([true, true, true]);
    expect([[310, 200], [390, 320], [390, 90], [280, 110]].map(([x, y]) => onTheWay(from, { x, y }, box))).toEqual([false, false, false, false]);
    expect(onTheWay({ x: 450, y: 90 }, { x: 450, y: 95 }, box)).toBe(false);
  });

  it("the stylesheet: an item crossed on the way doesn't highlight", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\n\[data-crossing\]>div>\.mi:hover:not\(\[aria-expanded="true"\]\)\{background:transparent\}/);
  });
});

describe("A list opened while something works on a project", () => {
  it("says Stopping… when Stop was pressed before", async () => {
    const d = desktop();
    d.projects.rows = [{ ...PILOT, state: "copying", percent: 40, stopping: true }];
    render(<App platform={d.platform} />);
    const r = await row("Pilot");
    expect(within(r).getByText("Stopping…")).toBeTruthy();
    expect((within(r).getByRole("button", { name: "Stop Pilot" }) as HTMLButtonElement).disabled).toBe(true);
    expect(within(r).getByText("40%")).toBeTruthy();
  });

  it("keeps what it heard while the list was read", async () => {
    const d = desktop();
    d.projects.rows = [PILOT, { ...PILOT, id: "b", name: "Finale" }];
    const answers: (() => void)[] = [];
    d.projects.list = () => { const then = [...d.projects.rows]; return new Promise((res) => answers.push(() => res(then))); };
    render(<App platform={d.platform} />);
    await waitFor(() => expect(answers.length).toBeGreaterThan(1));
    act(() => void d.projects.update("a", { state: "copying", percent: 0 }));
    await act(async () => answers.forEach((a) => a()));
    expect(within(await row("Pilot")).getByText("Copying files…")).toBeTruthy();
    expect(await row("Finale")).toBeTruthy();
  });
});

it("an editor open while the video is cut waits, then shows the lines as the cut left them", async () => {
  const d = desktop();
  d.projects.rows = [PILOT];
  d.projects.scripts.a = script("Before the cut");
  render(<App platform={d.platform} />);
  fireEvent.click(within(await row("Pilot")).getByRole("button", { name: "Edit Pilot" }));
  await screen.findAllByText("Before the cut");
  act(() => void d.projects.update("a", { state: "copying", percent: 0 }));
  expect(await screen.findByRole("dialog", { name: "Making the video without the cut parts" })).toBeTruthy();
  d.projects.scripts.a = script("After the cut");
  act(() => void d.projects.update("a", { state: "ready", percent: null }));
  expect((await screen.findAllByText("After the cut")).length).toBeGreaterThan(0);
  expect(screen.queryByText("Before the cut")).toBeNull();
});

describe("A double-click opens only what both clicks were on", () => {
  /** A double-click whose first click was on `first`, as when that closed a dialog over `second`. */
  const doubleClick = (first: HTMLElement, second: HTMLElement) => {
    fireEvent.mouseDown(first, { detail: 1 });
    fireEvent.mouseDown(second, { detail: 2 });
    fireEvent.doubleClick(second, { detail: 2 });
  };

  it("in Projects", async () => {
    const d = desktop();
    d.projects.rows = [PILOT];
    render(<App platform={d.platform} />);
    const r = await row("Pilot");
    doubleClick(screen.getByRole("button", { name: "New project" }), r);
    expect(editorOpen()).toBe(false);
    doubleClick(within(r).getByText("Pilot"), r);
    await waitFor(() => expect(editorOpen()).toBe(true));
  });

  it("in Library", async () => {
    const d = desktop();
    const videos = new FakeVideos();
    videos.rows = [{ folder: "C:\\v\\Pilot", video: "C:\\v\\Pilot\\dubbed.mp4", project: "Pilot", voices: [], lengthMs: 1000, sizeBytes: 1, dubbedMs: 1 } as unknown as DubbedVideo];
    videos.urls["C:\\v\\Pilot"] = "asset://pilot.mp4";
    render(<App platform={{ ...d.platform, videos }} />);
    await screen.findByRole("navigation");
    nav("Library");
    const r = await row("Pilot");
    doubleClick(screen.getByRole("link", { name: "Library" }), r);
    expect(screen.queryByRole("dialog")).toBeNull();
    doubleClick(r, r);
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });
});

describe("A project file opened while the app runs", () => {
  const FILE = "/home/jakub/Robots.dubit";

  it("shows Projects, which imports it", async () => {
    const d = desktop();
    render(<App platform={d.platform} />);
    await screen.findByRole("navigation");
    nav("Settings");
    await waitFor(() => expect(d.projects.openedListeners).toHaveLength(0));
    act(() => d.projects.open(FILE));
    await waitFor(() => expect(d.projects.imported).toEqual([FILE]));
    expect(screen.getByRole("heading", { level: 1, name: "Projects" })).toBeTruthy();
  });

  it("asks first when the editor has unsaved changes", async () => {
    const d = desktop();
    d.projects.rows = [PILOT];
    d.projects.scripts.a = script("Hi");
    render(<App platform={d.platform} />);
    fireEvent.click(within(await row("Pilot")).getByRole("button", { name: "Edit Pilot" }));
    fireEvent.click(await screen.findByRole("button", { name: "Add character" }));
    await waitFor(() => expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(false));
    act(() => d.projects.open(FILE));
    expect(await screen.findByRole("alertdialog")).toBeTruthy();
    expect(d.projects.imported).toEqual([]);
  });

  it("doesn't end a recording: it's imported once Projects is open", async () => {
    const d = playDesktop();
    d.projects.rows = [PILOT];
    d.projects.scripts.a = { characters: [{ id: "v", name: "Vela", colour: "#A98BFF" }], lines: [{ id: "1", character: "v", startMs: 0, endMs: 1000, text: "Hi" }] };
    render(<App platform={d.platform} />);
    await screen.findByRole("navigation");
    await hostParty(d.host);
    await choose(() => screen.getByLabelText("Project"), "a");
    await waitFor(() => expect(d.host.casts.length).toBeGreaterThan(0));
    act(() => d.host.emit({ cast: [{ id: "v", part: { kind: "host" } }] }));
    await waitFor(() => expect((screen.getByRole("button", { name: "Start recording" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Start recording" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Start recording" })).toBeNull());
    act(() => d.projects.open(FILE));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(d.projects.imported).toEqual([]);
    expect(d.projects.openedFirst).toEqual([FILE]);
  });
});
