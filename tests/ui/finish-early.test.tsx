// DUB-29 (Jakub, 17 Dec 12:42): "finish early button when dubbing (it should keep the unrecorded lines as the original)".
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RecordScreen } from "../../client/ui/src/features/record/RecordScreen";
import type { Project, Script } from "../../client/ui/src/ports";
import { FakeMic, FakeProjects, FakeTakes } from "./fakes/platform";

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

async function open(seed?: (t: FakeTakes) => void) {
  const projects = new FakeProjects();
  projects.rows = [PILOT];
  projects.scripts.p = SCRIPT;
  const takes = new FakeTakes();
  takes.lines.p = SCRIPT.lines.map(({ id, startMs, endMs }) => ({ id, startMs, endMs }));
  seed?.(takes);
  const done = vi.fn();
  render(<RecordScreen project={PILOT} projects={projects} takes={takes} mic={new FakeMic("allowed")} onDone={done} onSettings={() => {}} />);
  await waitFor(() => expect(within(screen.getByRole("navigation", { name: "Your lines" })).getAllByRole("button")).toHaveLength(3));
  return { done, takes };
}

describe("Finish early (DUB-29)", () => {
  it("asks, saying how many lines keep the original voice, then finishes", async () => {
    const { done } = await open((t) => t.seed("p", "a", "kept", 1_200));
    fireEvent.click(screen.getByRole("button", { name: /^Finish early/ }));
    const ask = screen.getByRole("alertdialog", { name: "Finish early?" });
    expect(ask.textContent).toContain("2 lines have no take. They keep the original voice.");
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
    expect(screen.getByRole("alertdialog").textContent).toContain("2 lines have no take.");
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

  it("isn't there once every line has a take", async () => {
    await open((t) => { t.seed("p", "a", "kept", 1_200); t.seed("p", "b", "kept", 10_000); t.seed("p", "c", "kept", 20_000); });
    expect(screen.queryByRole("button", { name: /^Finish early/ })).toBeNull();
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
