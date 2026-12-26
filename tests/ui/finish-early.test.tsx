// DUB-29 (Jakub, 17 Dec 12:42): "finish early button when dubbing (it should keep the unrecorded lines as the original)".
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../client/ui/src/App";
import { RecordScreen } from "../../client/ui/src/features/record/RecordScreen";
import type { CastPart, LobbyView, Project, Script } from "../../client/ui/src/ports";
import { FakeExport, FakeMic, FakeProjects, FakeTakes, hostingDesktop, JAKUB } from "./fakes/platform";
import { hostParty } from "./fakes/play";
import { choose } from "./fakes/select";

const PILOT: Project = { id: "p", name: "Pilot", lengthMs: 30_000, editedMs: Date.now(), state: "ready", percent: null };
const SCRIPT: Script = {
  characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }],
  lines: [
    { id: "a", character: "v", startMs: 1_200, endMs: 2_000, text: "Hold the course." },
    { id: "b", character: "v", startMs: 10_000, endMs: 12_000, text: "Nobody touches the map." },
    { id: "c", character: "v", startMs: 20_000, endMs: 21_500, text: "Seal it." },
  ],
};

beforeEach(() => {
  vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const early = () => screen.getByRole("button", { name: /^Finish early/ }) as HTMLButtonElement;

async function open(seed?: (t: FakeTakes) => void) {
  const projects = new FakeProjects();
  projects.rows = [PILOT];
  projects.scripts.p = SCRIPT;
  const takes = new FakeTakes();
  takes.lines.p = SCRIPT.lines.map(({ id, startMs, endMs }) => ({ id, startMs, endMs }));
  seed?.(takes);
  const done = vi.fn();
  render(<RecordScreen project={PILOT} projects={projects} takes={takes} mic={new FakeMic("allowed")} onDone={done} />);
  await waitFor(() => expect(within(screen.getByRole("navigation", { name: "Your lines" })).getAllByRole("button")).toHaveLength(3));
  return { done, takes };
}

describe("Finish early (DUB-29)", () => {
  it("asks, saying how many lines keep the original voice, then finishes", async () => {
    const { done } = await open((t) => t.seed("p", "a", "kept", 1_200));
    fireEvent.click(screen.getByRole("button", { name: /^Finish early/ }));
    const ask = screen.getByRole("alertdialog", { name: "Finish early?" });
    expect(ask.textContent).toContain("2 lines have no take yet, so they keep the original voice.");
    // Red, as End recording is for a party's host (DUB-195); Finish early only asks, so it stays plain.
    expect(within(ask).getByRole("button", { name: "Finish" }).className).toBe("btn del");
    expect(early().className).toBe("btn");
    fireEvent.click(within(ask).getByRole("button", { name: "Keep recording" }));
    expect(done).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Finish early/ }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Finish" }));
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("a recorded take not yet kept is kept first, so it isn't lost", async () => {
    const { done, takes } = await open((t) => t.seed("p", "a", "recorded", 1_200));
    fireEvent.click(screen.getByRole("button", { name: /^Finish early/ }));
    expect(screen.getByRole("alertdialog").textContent).toContain("2 lines have no take yet");
    await act(async () => { fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Finish" })); });
    await waitFor(() => expect(done).toHaveBeenCalled());
    expect((await takes.list("p")).find((t) => t.line === "a")?.state).toBe("kept");
  });

  it("the screen's keys rest while it asks", async () => {
    const { takes } = await open((t) => t.seed("p", "a", "kept", 1_200));
    fireEvent.click(screen.getByRole("button", { name: /^Finish early/ }));
    fireEvent.keyDown(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Keep recording" }), { key: "l" });
    await new Promise((r) => setTimeout(r, 20));
    expect((await takes.list("p")).some((t) => t.state === "later")).toBe(false);
  });

  // Jakub, 22 Dec: "Probably should add a shortcut to that (escape or something)" (DUB-81, AC9).
  it("Esc asks too, and Esc again keeps recording", async () => {
    await open((t) => t.seed("p", "a", "kept", 1_200));
    await waitFor(() => expect((screen.getByRole("button", { name: /^Finish early/ }) as HTMLButtonElement).disabled).toBe(false));
    act(() => { fireEvent.keyDown(window, { key: "Escape" }); });
    expect(screen.getByRole("alertdialog", { name: "Finish early?" })).toBeTruthy();
    act(() => { fireEvent.keyDown(window, { key: "Escape" }); });
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  // Always there since DUB-134; with nothing missing there is nothing to ask.
  it("goes on without asking once every line has a take, and Esc does nothing then", async () => {
    const { done, takes } = await open((t) => { t.seed("p", "a", "recorded", 1_200); t.seed("p", "b", "kept", 10_000); t.seed("p", "c", "kept", 20_000); });
    act(() => { fireEvent.keyDown(window, { key: "Escape" }); });
    expect(done).not.toHaveBeenCalled();
    expect(early().textContent).toBe("Finish early");
    fireEvent.click(early());
    await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect((await takes.list("p")).every((t) => t.state === "kept")).toBe(true);
  });
});

// Jakub, 17 Dec 23:54: "while recording, "N of M kept" is useless info. you can display how many are left in that place"
// and "i finished all my lines before the other player did but it didnt move me to the waiting room, instead I had to
// wait in dub recorder. Once you record all lines instead of Next line there should be [finish your takes] button in
// that place (also Enter shortcut) and it should move you to a place where you can see progress of other players."
// Jakub, 18 Dec 03:56: the button is just Finish (DUB-37).
describe("Lines left and Finish your takes (DUB-33)", () => {
  it("says how many lines have no take yet", async () => {
    await open((t) => t.seed("p", "a", "kept", 1_200));
    expect(screen.getByText("2 left")).toBeTruthy();
    expect(screen.queryByText(/ of \d+ kept/)).toBeNull();
  });

  it("once every line has a take, even one not kept yet, Finish your takes keeps them and goes on", async () => {
    const { done, takes } = await open((t) => { t.seed("p", "a", "recorded", 1_200); t.seed("p", "b", "kept", 10_000); t.seed("p", "c", "recorded", 20_000); });
    expect(screen.getByText("0 left")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Next line/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Finish\s*Enter$/ }));
    await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
    expect((await takes.list("p")).every((t) => t.state === "kept")).toBe(true);
  });

  it("Enter does the same", async () => {
    const { done } = await open((t) => { t.seed("p", "a", "kept", 1_200); t.seed("p", "b", "recorded", 10_000); t.seed("p", "c", "kept", 20_000); });
    await screen.findByRole("button", { name: /^Finish\s*Enter$/ });
    act(() => { fireEvent.keyDown(window, { key: "Enter" }); });
    await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
  });
});

// Jakub, 25 Dec: "The finish early button should be moved to the end of the lines list. It should be always visible for
// host and should warn if there are still lines to record."
describe("Finish early below the lines (DUB-134)", () => {
  it("is after the list, outside the part that scrolls, and not in the bottom bar", async () => {
    await open();
    const nav = screen.getByRole("navigation", { name: "Your lines" });
    const rows = nav.querySelector(".rec-rows")!;
    expect(nav.nextElementSibling!.contains(early())).toBe(true);
    expect(rows.compareDocumentPosition(early()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^Finish early/ })).toHaveLength(1);
    // Only the lines give way when the window is low.
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/\.rec-lines-f\{[^}]*flex-shrink:0/);
    expect(css).toMatch(/\.rec-rows\{[^}]*flex:1;min-height:0;overflow-y:auto/);
  });

  it("stays while a take records, off until it's done", async () => {
    await open();
    await waitFor(() => expect(early().disabled).toBe(false));
    act(() => { fireEvent.keyDown(window, { key: "r" }); });
    await screen.findByRole("button", { name: /^Stop/ });
    expect(early().disabled).toBe(true);
  });

  const OLA = { peer: 1, name: "Ola", device: "browser", connected: true, inLobby: true } as LobbyView["players"][number];
  /** The host's Record in a party: a, b and c are the host's, and Ola has `ola` of her two lines kept. */
  async function party(ola: number, seed: (t: FakeTakes) => void) {
    const d = hostingDesktop(JAKUB, "online");
    const takes = new FakeTakes();
    const theirs = [{ id: "x", character: "o", startMs: 4_000, endMs: 5_000, text: "Aye." }, { id: "y", character: "o", startMs: 6_000, endMs: 7_000, text: "No." }];
    d.projects.rows = [PILOT];
    d.projects.scripts.p = { characters: [...SCRIPT.characters, { id: "o", name: "Orin", colour: "#22C55E" }], lines: [...SCRIPT.lines, ...theirs] };
    takes.lines.p = d.projects.scripts.p.lines.map(({ id, startMs, endMs }) => ({ id, startMs, endMs }));
    render(<App platform={{ ...d.platform, takes, mic: new FakeMic("allowed"), exporter: new FakeExport() }} />);
    await hostParty(d.host, { status: "open", code: "KXR-428", joinLink: null, players: [OLA] });
    await choose(() => screen.getByLabelText("Project"), "p");
    // The app sets the cast once the project is picked, which gives everyone the original voice again.
    await waitFor(() => expect(d.host.casts.length).toBeGreaterThan(0));
    await waitFor(() => expect(document.querySelector('[data-character="Vela"]')).toBeTruthy());
    const cast = (kept: number) => [
      { id: "v", part: { kind: "host" } as CastPart, clips: { sent: 0, failed: 0, total: 3 }, kept: 0 },
      { id: "o", part: { kind: "player", name: "Ola" } as CastPart, clips: { sent: 2, failed: 0, total: 2 }, kept },
    ];
    act(() => d.host.emit({ cast: cast(ola) }));
    const start = screen.getByRole("button", { name: "Start recording" }) as HTMLButtonElement;
    await waitFor(() => expect(start.disabled).toBe(false));
    fireEvent.click(start);
    await screen.findByRole("table", { name: "Progress" });
    // Once more: Start recording can set the cast again, and the fake host then gives everyone the original voice.
    act(() => d.host.emit({ cast: cast(ola) }));
    seed(takes);
    fireEvent.click(await screen.findByRole("button", { name: "Record your lines" }));
    await waitFor(() => expect(early().disabled).toBe(false));
    return { ...d, takes, olaKept: (n: number) => act(() => d.host.emit({ cast: cast(n) })) };
  }

  it("a party's host: asks with everyone's missing lines, then ends the recording for everyone", async () => {
    const d = await party(1, (t) => { t.seed("p", "a", "kept", 1_200); t.seed("p", "b", "recorded", 10_000); });
    fireEvent.click(early());
    const ask = screen.getByRole("alertdialog", { name: "End recording?" });
    // c, and one of Ola's; b has a take that is kept first.
    expect(ask.textContent).toContain("Finishing early ends the recording for everyone. 2 lines have no take yet, so they keep the original voice.");
    d.olaKept(2);
    expect(ask.textContent).toContain("1 line has no take yet");
    fireEvent.click(within(ask).getByRole("button", { name: "Keep recording" }));
    expect(d.host.recordingEnds).toBe(0);
    act(() => { fireEvent.keyDown(window, { key: "Escape" }); });
    fireEvent.click(within(screen.getByRole("alertdialog", { name: "End recording?" })).getByRole("button", { name: "End recording" }));
    await screen.findByRole("button", { name: "Export" });
    expect(d.host.recordingEnds).toBe(1);
    expect((await d.takes.list("p")).find((t) => t.line === "b")?.state).toBe("kept");
  });

  it("a party's host with no lines of their own left is still told about the players'", async () => {
    const d = await party(0, (t) => { for (const l of SCRIPT.lines) t.seed("p", l.id, "kept", l.startMs); });
    fireEvent.click(early());
    expect(screen.getByRole("alertdialog").textContent).toContain("2 lines have no take yet");
    fireEvent.click(screen.getByRole("button", { name: "Keep recording" }));
    d.olaKept(2);
    fireEvent.click(early());
    await screen.findByRole("button", { name: "Export" });
    expect(d.host.recordingEnds).toBe(1);
  });
});
