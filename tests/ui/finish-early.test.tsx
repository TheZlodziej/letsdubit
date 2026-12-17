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
    fireEvent.click(screen.getByRole("button", { name: "Finish early" }));
    const ask = screen.getByRole("alertdialog", { name: "Finish early?" });
    expect(ask.textContent).toContain("2 lines have no take. They keep the original voice.");
    fireEvent.click(within(ask).getByRole("button", { name: "Keep recording" }));
    expect(done).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Finish early" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Finish" }));
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("a recorded take not yet kept is kept first, so it isn't lost", async () => {
    const { done, takes } = await open((t) => t.seed("p", "a", "recorded", 1_200));
    fireEvent.click(screen.getByRole("button", { name: "Finish early" }));
    expect(screen.getByRole("alertdialog").textContent).toContain("2 lines have no take.");
    await act(async () => { fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Finish" })); });
    await waitFor(() => expect(done).toHaveBeenCalled());
    expect((await takes.list("p")).find((t) => t.line === "a")?.state).toBe("kept");
  });

  it("the screen's keys rest while it asks", async () => {
    const { takes } = await open((t) => t.seed("p", "a", "kept", 1_200));
    fireEvent.click(screen.getByRole("button", { name: "Finish early" }));
    fireEvent.keyDown(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Keep recording" }), { key: "l" });
    await new Promise((r) => setTimeout(r, 20));
    expect((await takes.list("p")).some((t) => t.state === "later")).toBe(false);
  });

  it("isn't there once every line has a take", async () => {
    await open((t) => { t.seed("p", "a", "kept", 1_200); t.seed("p", "b", "kept", 10_000); t.seed("p", "c", "kept", 20_000); });
    expect(screen.queryByRole("button", { name: "Finish early" })).toBeNull();
  });
});
