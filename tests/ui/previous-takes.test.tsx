// DUB-93, Jakub, 23 Dec: "I'd like to be able to go back to one of my previous attempts".
import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PartyTakes } from "../../client/ui/src/features/record/partyTakes";
import { RecordScreen } from "../../client/ui/src/features/record/RecordScreen";
import type { LineTake, Project, Script } from "../../client/ui/src/ports";
import { FakeMic, FakeProjects, FakeTakes } from "./fakes/platform";
import { recordAfterStill } from "./fakes/still";

const PILOT: Project = { id: "p", name: "Pilot", lengthMs: 30_000, editedMs: 0, state: "ready", percent: null };
const SCRIPT: Script = {
  characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }],
  lines: [{ id: "a", character: "v", startMs: 0, endMs: 2_000, text: "Hold the course." }, { id: "b", character: "v", startMs: 10_000, endMs: 12_000, text: "Seal it." }],
};

let frames: FrameRequestCallback[] = [];
let played: string[] = [];
beforeEach(() => {
  frames = [];
  played = [];
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => { frames.push(cb); return frames.length; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => { frames = []; });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) { if (this.matches("[data-take]")) played.push(this.getAttribute("src")!); return Promise.resolve(); });
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  // The room for a waveform: the current take's row also says Current.
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) { return this.closest("[data-current]") ? 223 : 295; });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const tick = (s: number) => act(() => {
  (screen.getByLabelText("Pilot video") as HTMLVideoElement).currentTime = s;
  const now = frames;
  frames = [];
  for (const f of now) f(s * 1000);
});

/** Record with line a's takes: the last of `starts` is the current one. */
async function record(starts: number[]) {
  const projects = new FakeProjects();
  projects.rows = [PILOT];
  projects.scripts.p = SCRIPT;
  const takes = new FakeTakes();
  takes.lines.p = SCRIPT.lines.map(({ id, startMs, endMs }) => ({ id, startMs, endMs }));
  for (const at of starts) await takes.save("p", "a", at, { rate: 48_000, samples: new Float32Array(10) });
  render(<RecordScreen project={PILOT} projects={projects} takes={takes} mic={new FakeMic("allowed")} onDone={() => {}} onSettings={() => {}} />);
  await waitFor(() => expect((screen.getByRole("button", { name: /^(Record|Retake)/ }) as HTMLButtonElement).disabled).toBe(false));
  return takes;
}
const button = () => screen.queryByRole("button", { name: "Takes" }) as HTMLButtonElement | null;
const open = () => { fireEvent.click(button()!); return within(screen.getByRole("dialog", { name: "Takes" })); };
const uses = () => [...document.querySelectorAll(".take-use")].map((b) => b.getAttribute("aria-label"));

describe("The Takes menu", () => {
  // Jakub, 23 Dec: "the menu should be visible all the time (enabled/disabled) but i dont want the button to appear out of nowhere".
  it("is always there, off until the line has a previous take", async () => {
    await record([]);
    expect(button()!.disabled).toBe(true);
    recordAfterStill(screen.getByRole("button", { name: /^Record/ }));
    tick(3);
    await waitFor(() => expect(screen.getByRole("button", { name: /^Retake/ })).toBeTruthy());
    expect(button()!.disabled).toBe(true);
    recordAfterStill(screen.getByRole("button", { name: /^Retake/ }));
    tick(3);
    await waitFor(() => expect(button()!.disabled).toBe(false));
    fireEvent.click(within(screen.getByRole("navigation", { name: "Your lines" })).getAllByRole("button")[1]);
    expect(button()!.disabled).toBe(true);
  });

  it("lists the current take, marked, then the previous ones, newest first, with no numbers or times", async () => {
    await record([100, 200, 300]);
    const menu = open();
    expect(uses()).toEqual(["Current take", "Use take 2", "Use take 1"]);
    expect(menu.getByRole("heading", { name: "Previous takes" })).toBeTruthy();
    expect(document.querySelector(".takes")!.textContent).toBe("CurrentPrevious takes");
    expect(menu.getAllByRole("button", { name: /^Preview take/ })).toHaveLength(3);
    // As coarse as the tracks' bars (Jakub, 23 Dec: "Make the waveform lower resolution so it matches the style").
    expect([...document.querySelectorAll(".take-wave")].map((w) => w.children.length)).toEqual([56, 74, 74]);
    await waitFor(() => expect(Math.max(...[...document.querySelectorAll<HTMLElement>(".take-wave > span")].map((b) => parseFloat(b.style.height)))).toBeGreaterThan(20));
  });

  // Jakub, 23 Dec: "each little waveform pistil should be the same width no matter the screen width".
  it("shows fewer bars where there's less room, each as wide", async () => {
    await record([100, 200]);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(119);
    open();
    expect([...document.querySelectorAll(".take-wave")].map((w) => w.children.length)).toEqual([30, 30]);
    const css = readFileSync("client/ui/src/components/app.css", "utf8");
    expect(css).toContain(".take-wave>span{flex:0 0 3px}");
  });

  it("a click goes back to that take, which is played and shown from then on", async () => {
    const takes = await record([100, 200, 300]);
    open();
    fireEvent.click(screen.getByRole("button", { name: "Use take 1" }));
    await waitFor(() => expect(takes.calls).toContain("use a 1"));
    expect(screen.queryByRole("dialog", { name: "Takes" })).toBeNull();
    await waitFor(() => expect(document.querySelector("audio[data-take]")?.getAttribute("src")).toBe("take://p/a/1"));
    open();
    expect(uses()).toEqual(["Current take", "Use take 3", "Use take 2"]);
  });

  it("shows the Take start the take was left with", async () => {
    const takes = await record([100]);
    await takes.move("p", "a", 300);
    cleanup();
    await takes.save("p", "a", 200, { rate: 48_000, samples: new Float32Array(10) });
    const projects = new FakeProjects();
    projects.scripts.p = SCRIPT;
    render(<RecordScreen project={PILOT} projects={projects} takes={takes} mic={new FakeMic("allowed")} onDone={() => {}} onSettings={() => {}} />);
    await waitFor(() => expect(button()?.disabled).toBe(false));
    const offset = () => document.querySelector(".rec-slip output")!.textContent;
    fireEvent.click(screen.getByRole("button", { name: "Move take 0.1 seconds earlier" }));
    expect(offset()).toBe("−0.10 s");
    open();
    fireEvent.click(screen.getByRole("button", { name: "Use take 1" }));
    await waitFor(() => expect(offset()).toBe("+0.30 s"));
  });

  it("Preview plays that take over the video and leaves the current one", async () => {
    const takes = await record([0, 200]);
    open();
    fireEvent.click(screen.getByRole("button", { name: "Preview take 1" }));
    await waitFor(() => expect(document.querySelector("audio[data-take]")?.getAttribute("src")).toBe("take://p/a/1"));
    tick(0.05);
    expect(played).toEqual(["take://p/a/1"]);
    expect(document.querySelector(".take[data-playing] .take-use")!.getAttribute("aria-label")).toBe("Use take 1");
    expect(document.querySelector(".take-head")).toBeTruthy();
    // The other one instead.
    fireEvent.click(screen.getByRole("button", { name: "Preview take 2" }));
    tick(0.3);
    expect(played).toEqual(["take://p/a/1", "take://p/a/2"]);
    fireEvent.click(within(screen.getByRole("dialog", { name: "Takes" })).getByRole("button", { name: "Stop" }));
    expect(document.querySelector(".take-head")).toBeNull();
    expect(takes.calls.some((c) => c.startsWith("use"))).toBe(false);
  });

  // Jakub, 23 Dec: "when you are playing the preview replace the waveform with the one you were previewing".
  it("Your take shows the previewed take's waveform until it stops", async () => {
    const takes = await record([0, 0]);
    // Take 1 is loud, take 2 silent.
    takes.waveform = async (_p, _l, n) => new Uint8Array(200).fill(n === 1 ? 180 : 0);
    const loudest = () => Math.max(0, ...[...document.querySelectorAll<HTMLElement>(".rec-wave-take > span")].map((b) => parseFloat(b.style.height)));
    // The current take's waveform is read again with the new sound.
    fireEvent.click(screen.getByRole("checkbox", { name: "Normalize loudness" }));
    await waitFor(() => expect(loudest()).toBe(2));
    open();
    fireEvent.click(screen.getByRole("button", { name: "Preview take 1" }));
    await waitFor(() => expect(loudest()).toBeGreaterThan(20));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Takes" })).getByRole("button", { name: "Stop" }));
    expect(loudest()).toBe(2);
  });

  it("after a previous take's Preview, Preview plays the current one again", async () => {
    await record([0, 0]);
    open();
    fireEvent.click(screen.getByRole("button", { name: "Preview take 1" }));
    await waitFor(() => expect(document.querySelector(".take-head")).toBeTruthy());
    tick(0.05); tick(5);
    fireEvent.click(screen.getByRole("button", { name: /^Preview Space|^PreviewSpace/ }));
    tick(0.05);
    expect(played).toEqual(["take://p/a/1", "take://p/a/2"]);
  });

  it("Escape and a press elsewhere close it, without asking to finish early", async () => {
    await record([100, 200]);
    open();
    fireEvent.keyDown(screen.getByRole("dialog", { name: "Takes" }), { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Takes" })).toBeNull();
    expect(screen.queryByText("Finish early?")).toBeNull();
    open();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("dialog", { name: "Takes" })).toBeNull();
    // A new window size moves its button.
    open();
    fireEvent(window, new Event("resize"));
    expect(screen.queryByRole("dialog", { name: "Takes" })).toBeNull();
  });

  it("is off while recording", async () => {
    await record([100, 200]);
    fireEvent.click(screen.getByRole("button", { name: /^Retake/ }));
    expect(button()!.disabled).toBe(true);
  });

  it("stands above its button, over the tracks that would cut it off", () => {
    const css = readFileSync("client/ui/src/components/app.css", "utf8");
    expect(css).toMatch(/\.menu\{position:fixed/);
    expect(css).toMatch(/\.takes\{[^}]*overflow-y:auto/);
  });
});

describe("A player's previous takes", () => {
  const rec = (n: number) => ({ rate: 48_000, samples: new Float32Array(n) });
  const setup = () => {
    const sent: { at: number; samples: number; tries: number; normalize: boolean }[] = [];
    const t = new PartyTakes([{ id: "1", startMs: 0, endMs: 1000 }], (_l, at, r, tries, normalize) => { sent.push({ at, samples: r.samples.length, tries, normalize }); });
    return { t, sent };
  };
  const numbers = ([r]: LineTake[]) => [r.number, r.previous.map((p) => p.number)];

  it("go back with their own start and loudness, and are sent at once", async () => {
    const { t, sent } = setup();
    await t.save("", "1", 100, rec(1), false);
    await t.move("", "1", 200);
    await t.keep("", "1");
    expect(numbers(await t.save("", "1", 150, rec(2)))).toEqual([2, [1]]);
    await t.keep("", "1");
    const rows = await t.use("", "1", 1);
    expect(numbers(rows)).toEqual([1, [2]]);
    expect(rows[0]).toMatchObject({ state: "kept", startMs: 100, offsetMs: 200, normalized: false });
    await t.keep("", "1");
    // Going back isn't another recording for the stats.
    expect(sent.at(-1)).toEqual({ at: 300, samples: 1, tries: 2, normalize: false });
    // The take, moved, the next one, and back.
    expect(sent).toHaveLength(4);
  });

  it("are five at most; the oldest goes, but not the one used until the retake", async () => {
    const { t } = setup();
    for (let n = 1; n <= 6; n++) await t.save("", "1", 0, rec(n));
    expect(numbers(await t.save("", "1", 0, rec(7)))).toEqual([7, [6, 5, 4, 3, 2]]);
    await t.use("", "1", 2);
    expect(numbers(await t.save("", "1", 0, rec(8)))).toEqual([8, [7, 6, 5, 4, 2]]);
    await expect(t.use("", "1", 1)).rejects.toThrow();
  });
});
