// DUB-209, Jakub, 1 Jan: "after you finish recording it would be nice to see all of your takes in a row (maybe from
// progress screen?)".
import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../client/ui/src/App";
import { inARow, partAt, rowLength } from "../../client/ui/src/features/record/takesRow";
import { TakesPlayer } from "../../client/ui/src/features/record/TakesPlayer";
import type { Line, LineTake, PartyGame } from "../../client/ui/src/ports";
import { browser, FakeProjects, FakeTakes } from "./fakes/platform";
import { onPhone } from "./fakes/phone";
import { blobs, lineSounds } from "./fakes/sounds";

const line = (id: string, startMs: number, endMs: number, character = "v"): Line => ({ id, character, startMs, endMs, text: `Line ${id}` });
const take = (id: string, startMs: number | null, offsetMs = 0): LineTake => ({ line: id, state: startMs == null ? "todo" : "kept", number: startMs == null ? null : 1, startMs, offsetMs, previous: [] });

describe("The row", () => {
  const spans = (lines: Line[], takes: LineTake[]) => inARow(lines, takes).map((p) => [p.line.id, p.fromMs, p.toMs]);

  it("has the lines with a take, in the video's order, from a second before to a second after", () => {
    const lines = [line("b", 20_000, 21_000), line("a", 5_000, 7_000), line("c", 40_000, 41_000)];
    expect(spans(lines, [take("a", 5_000), take("b", 20_000), take("c", null)])).toEqual([["a", 4_000, 8_150], ["b", 19_000, 22_150]]);
  });

  it("lines close to each other play on, without a jump or a repeat", () => {
    expect(spans([line("a", 500, 2_000), line("b", 2_400, 3_000), line("c", 4_500, 5_000)], [take("a", 500), take("b", 2_400), take("c", 4_500)]))
      .toEqual([["a", 0, 2_400], ["b", 2_400, 4_150], ["c", 4_150, 6_150]]);
  });

  it("starts early enough for a take moved earlier, and leaves out one whose sound isn't here", () => {
    expect(spans([line("a", 5_000, 6_000), line("b", 9_000, 9_500)], [take("a", 5_000, -1_500), { ...take("b", null), state: "kept" }])).toEqual([["a", 2_500, 7_150]]);
  });

  it("knows which line plays at a time of the whole", () => {
    const row = inARow([line("a", 5_000, 7_000), line("b", 20_000, 21_000)], [take("a", 5_000), take("b", 20_000)]);
    expect([rowLength(row), partAt(row, 0), partAt(row, 4_149), partAt(row, 4_150), rowLength([])]).toEqual([7_300, 0, 0, 1, 0]);
  });
});

let frames: FrameRequestCallback[] = [];
let playing = new Set<HTMLMediaElement>();
beforeEach(() => {
  localStorage.clear();
  frames = [];
  playing = new Set();
  blobs();
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => { frames.push(cb); return frames.length; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => { frames = []; });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) { playing.add(this); return Promise.resolve(); });
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(function (this: HTMLMediaElement) { playing.delete(this); });
  vi.spyOn(HTMLMediaElement.prototype, "paused", "get").mockImplementation(function (this: HTMLMediaElement) { return !playing.has(this); });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const video = () => document.querySelector<HTMLVideoElement>("video[data-on]")!;
const frame = (s?: number) => act(() => {
  if (s != null) video().currentTime = s;
  const now = frames;
  frames = [];
  for (const f of now) f(0);
});
const settle = () => act(async () => { await new Promise((r) => setTimeout(r)); });
/** The takes heard now, by their address. */
const said = () => [...document.querySelectorAll<HTMLAudioElement>("audio[data-take]")].filter((a) => playing.has(a) && !a.muted).map((a) => a.getAttribute("src")).sort();
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

const LINES = [line("a", 5_000, 7_000), line("b", 7_400, 9_000, "b"), line("c", 20_000, 21_000)];
async function open({ voices = false, seeded = true } = {}) {
  const projects = new FakeProjects(), takes = new FakeTakes();
  projects.scripts.p = { characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }, { id: "b", name: "Bolt", colour: "#22C55E" }], lines: LINES };
  if (voices) projects.lineSounds = async () => lineSounds();
  takes.lines.p = LINES;
  if (seeded) for (const l of LINES) takes.seed("p", l.id, "kept", l.startMs);
  const onClose = vi.fn();
  const source = { project: "p", projects, takes };
  render(<TakesPlayer source={source} onClose={onClose} />);
  await settle();
  return { takes, onClose };
}

describe("The player", () => {
  it("plays every take after the other and stops at the first one again", async () => {
    await open();
    frame();
    expect([video().currentTime, playing.has(video()), screen.getByText("1 / 3")]).toEqual([4, true, expect.anything()]);
    expect(said()).toEqual([]);
    frame(5.1);
    expect(said()).toEqual(["take://p/a/1"]);
    frame(7.4);
    await settle();
    frame();
    expect([screen.getByText("2 / 3"), screen.getByText("Line b"), screen.getByText("Bolt")]).toHaveLength(3);
    // The end of the first take is heard over the second line.
    frame(7.6);
    expect(said()).toEqual(["take://p/a/1", "take://p/b/1"]);
    frame(8.2);
    expect(said()).toEqual(["take://p/b/1"]);
    frame(10.2);
    await settle();
    frame();
    expect(video().currentTime).toBe(19);
    frame(22.2);
    await settle();
    expect([screen.getByText("1 / 3"), playing.size, button("Play").disabled]).toEqual([expect.anything(), 0, false]);
  });

  it("sounds as the finished video: the character is silent, the rest is whole; unsplit, the original is turned down", async () => {
    await open({ voices: true });
    frame(); frame(5.1);
    const loud = () => Object.fromEntries([...document.querySelectorAll<HTMLMediaElement>("audio[data-part], video")].filter((a) => playing.has(a) && !a.muted).map((a) => [a.dataset.part ?? "video", a.volume]));
    expect(loud()).toEqual({ background: 1, others: 1 });
    cleanup(); playing.clear();
    await open();
    frame(); frame(4.5);
    expect(loud()).toEqual({ video: 1 });
    frame(5.1);
    expect(loud().video).toBeCloseTo(0.178, 2);
  });

  it("goes to the next and the previous line, pauses with Space and closes with Escape", async () => {
    const { onClose } = await open();
    frame(5.1);
    fireEvent.keyDown(screen.getByRole("dialog", { name: "Your takes" }), { key: " " });
    expect([playing.size, button("Previous line").disabled]).toEqual([0, true]);
    fireEvent.click(button("Next line"));
    fireEvent.click(button("Next line"));
    await settle();
    frame();
    expect([video().currentTime, playing.size, button("Next line").disabled]).toEqual([19, 0, true]);
    fireEvent.click(button("Play"));
    frame();
    expect(playing.has(video())).toBe(true);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });

  it("says why a take can't play, and the other lines still do", async () => {
    const good = FakeTakes.prototype.audioUrl;
    vi.spyOn(FakeTakes.prototype, "audioUrl").mockImplementation(async function (this: FakeTakes, p, l, n) { if (l === "a") throw "@disk_full"; return good.call(this, p, l, n); });
    await open();
    frame();
    expect(screen.getByRole("alert").textContent).toBe("Failed to play the take because your disk is full.");
    fireEvent.click(button("Next line"));
    await settle();
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(button("Play"));
    frame(); frame(7.5);
    expect(said()).toEqual(["take://p/b/1"]);
  });

  it("without a take on this device it says so", async () => {
    await open({ seeded: false });
    expect(screen.getByText("Your takes aren't on this device. The host has them.")).toBeTruthy();
    expect(button("Play").disabled).toBe(true);
  });
});

const game = (kept: number) => ({ status: "joined" as const, code: "KXR-428", name: "Ola", me: 1, hostName: "Marek", recording: true, game: 1, people: [{ peer: 1, name: "Ola", device: "browser" as const, connected: true }],
  roles: [{ name: "Vela", colour: "#A98BFF", lines: 1, playedBy: "Ola", kept }, { name: "Bolt", colour: "#22C55E", lines: 2, playedBy: "Marek", kept: 2 }], clips: [{ character: "Vela", count: 1 }] });
async function progress(kept: number) {
  const b = browser("KXR-428", "Ola");
  b.player.clipFiles = [{ line: { ...line("a", 5_000, 7_000), character: "Vela" }, leadMs: 3_000, url: "blob:clip" }];
  vi.stubGlobal("fetch", async () => ({ arrayBuffer: async () => new ArrayBuffer(0) }));
  const saved: PartyGame = { places: [], lines: [{ line: "a", state: "kept", tries: 1, previous: [], sent: true, take: { number: 1, startMs: 5_000, offsetMs: 0, normalize: false, recording: { rate: 48_000, samples: new Float32Array(48_000) } } }] };
  render(<App platform={{ ...b.platform, takeShelf: { load: async () => saved, save: async () => {}, stand: async () => {} } }} />);
  await act(async () => b.player.emit(game(kept)));
  return b;
}

describe("Play your takes on Progress", () => {
  it("is off until a line is saved", async () => {
    const b = await progress(0);
    const bright = () => [...document.querySelectorAll(".footer .btn.pri")].map((x) => x.textContent);
    expect([button("Play your takes").disabled, bright()]).toEqual([true, ["Record your lines"]]);
    await act(async () => b.player.emit(game(1)));
    // Jakub, 1 Jan: "When you record all the lines the primary should be preview and not record your lines anymore".
    expect([button("Play your takes").disabled, bright()]).toEqual([false, ["Play your takes"]]);
  });

  // Jakub, 1 Jan: "the buttons should be the same, just disabled".
  it.each(["wide", "phone"])("is there without a character too, off, as Record your lines is (%s)", async (where) => {
    if (where === "phone") onPhone();
    const b = await progress(0);
    await act(async () => b.player.emit({ roles: game(0).roles.map((r) => ({ ...r, playedBy: "Marek" })) }));
    expect([button("Play your takes").disabled, button("Record your lines").disabled]).toEqual([true, true]);
    expect(document.querySelector(".footer .btn.pri")).toBeNull();
  });

  it("plays a player's takes from their clips, and closes back to Progress", async () => {
    await progress(1);
    fireEvent.click(button("Play your takes"));
    const box = await screen.findByRole("dialog", { name: "Your takes" });
    await waitFor(() => expect(within(box).getByText("Vela")).toBeTruthy());
    await settle();
    frame();
    // The clip begins 3 s before the line, the row 1 s before it.
    expect([video().getAttribute("src"), video().currentTime]).toEqual(["blob:clip", 2]);
    fireEvent.click(button("Close"));
    expect([screen.queryByRole("dialog"), playing.size]).toEqual([null, 0]);
    expect(screen.getByRole("table", { name: "Progress" })).toBeTruthy();
  });

  it("is a screen of its own on a phone, with the lines to go to", async () => {
    onPhone();
    const b = await progress(0);
    const big = () => document.querySelector(".ph-big button")!.getAttribute("aria-label");
    expect(big()).toBe("Record your lines");
    await act(async () => b.player.emit(game(1)));
    expect([big(), button("Record your lines").disabled]).toEqual(["Play your takes", false]);
    fireEvent.click(button("Play your takes"));
    await screen.findByRole("heading", { name: "Your takes" });
    await waitFor(() => expect(document.querySelector(".ph-line[aria-current=step]")?.textContent).toContain("Line a"));
    fireEvent.click(button("Back"));
    expect(screen.getByRole("heading", { name: "Progress" })).toBeTruthy();
  });

  it("a small window keeps every button: the messages go over them", () => {
    const css = readFileSync("client/ui/src/components/app.css", "utf8");
    expect(css).toMatch(/@media \(max-width:1200px\)\{\s*\.footer:has\(\.play-takes~\.btn~\.btn\)\{flex-wrap:wrap/);
  });
});
