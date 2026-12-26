// DUB-186, Jakub, 26 Dec: "pausing the preview should also be space button (not escape)".
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RecordScreen } from "../../client/ui/src/features/record/RecordScreen";
import type { Project } from "../../client/ui/src/ports";
import { FakeMic, FakeProjects, FakeTakes } from "./fakes/platform";

const PILOT: Project = { id: "p", name: "Pilot", lengthMs: 30_000, editedMs: 0, state: "ready", percent: null };
const LINES = [{ id: "a", character: "v", startMs: 10_000, endMs: 12_000, text: "Hold the course." }];

beforeEach(() => {
  vi.spyOn(window, "requestAnimationFrame").mockReturnValue(1);
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const stop = () => screen.queryByRole("button", { name: /^Stop ?Space$/ });
const press = (key: string, more = {}, on: Element = document.body) => fireEvent.keyDown(on, { key, ...more });

async function record() {
  const projects = new FakeProjects();
  projects.rows = [PILOT];
  projects.scripts.p = { characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }], lines: LINES };
  const takes = new FakeTakes();
  takes.lines.p = LINES;
  for (const at of [10_000, 10_100]) await takes.save("p", "a", at, { rate: 48_000, samples: new Float32Array(10) });
  const mic = new FakeMic("allowed");
  render(<RecordScreen project={PILOT} projects={projects} takes={takes} mic={mic} onDone={() => {}} />);
  await waitFor(() => expect((screen.getByRole("button", { name: /^Retake/ }) as HTMLButtonElement).disabled).toBe(false));
  return { takes, mic };
}

it("Space starts the Preview and stops it; Escape doesn't", async () => {
  const { takes, mic } = await record();
  press(" ");
  expect(stop()).toBeTruthy();
  press("Escape");
  expect(stop()).toBeTruthy();
  expect(screen.queryByText("Finish early?")).toBeNull();
  // Held down it doesn't go on and off.
  press(" ", { repeat: true });
  expect(stop()).toBeTruthy();
  press(" ");
  expect(stop()).toBeNull();
  expect((document.querySelector("video") as HTMLVideoElement).currentTime).toBe(10);
  expect([mic.held, takes.saved.length]).toEqual([false, 2]);
});

it("while recording it's still Escape that stops, and Stop says so", async () => {
  await record();
  fireEvent.click(screen.getByRole("button", { name: /^Retake/ }));
  fireEvent.click(await screen.findByRole("button", { name: /^Record/ }));
  expect(screen.getByRole("button", { name: /^Stop ?Esc$/ })).toBeTruthy();
  press(" ");
  expect(screen.getByRole("button", { name: /^Stop ?Esc$/ })).toBeTruthy();
  press("Escape");
  expect(screen.queryByRole("button", { name: /^Stop/ })).toBeNull();
});

it("in the Takes menu Space stops the take in Preview and uses none, and Escape closes the menu", async () => {
  const { takes } = await record();
  fireEvent.click(screen.getByRole("button", { name: "Takes" }));
  fireEvent.click(screen.getByRole("button", { name: "Preview take 1" }));
  await waitFor(() => expect(stop()).toBeTruthy());
  const use = screen.getByRole("button", { name: "Use take 1" });
  use.focus();
  // Not prevented, the browser would press the take too.
  expect(press(" ", {}, use)).toBe(false);
  expect(stop()).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("dialog", { name: "Takes" }));
  expect(takes.calls.some((c) => c.startsWith("use"))).toBe(false);
  // With nothing playing, Space is the button's own.
  expect(press(" ", {}, screen.getByRole("button", { name: "Preview take 1" }))).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Preview take 1" }));
  await waitFor(() => expect(stop()).toBeTruthy());
  press("Escape", {}, screen.getByRole("dialog", { name: "Takes" }));
  expect(screen.queryByRole("dialog", { name: "Takes" })).toBeNull();
  expect(stop()).toBeTruthy();
});
