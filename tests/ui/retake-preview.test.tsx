// DUB-185, Jakub, 26 Dec: "pressing retake should first erase current take so you can hear clear preview and then force
// you to press play again", "when previewing video you should not be able to check match loudness checkbox".
import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PartyTakes } from "../../client/ui/src/features/record/partyTakes";
import { RecordScreen } from "../../client/ui/src/features/record/RecordScreen";
import type { Project, Script } from "../../client/ui/src/ports";
import { FakeMic, FakeProjects, FakeTakes } from "./fakes/platform";

const PILOT: Project = { id: "p", name: "Pilot", lengthMs: 30_000, editedMs: 0, state: "ready", percent: null };
const SCRIPT: Script = {
  characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }],
  lines: [{ id: "a", character: "v", startMs: 10_000, endMs: 12_000, text: "Hold the course." }, { id: "b", character: "v", startMs: 20_000, endMs: 22_000, text: "Seal it." }],
};

let frames: FrameRequestCallback[] = [];
let played: string[] = [];
beforeEach(() => {
  frames = [];
  played = [];
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => { frames.push(cb); return frames.length; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => { frames = []; });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) { played.push(this.matches("[data-take]") ? "take" : "video"); return Promise.resolve(); });
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const tick = (s: number) => act(() => {
  (screen.getByLabelText("Pilot video") as HTMLVideoElement).currentTime = s;
  const now = frames;
  frames = [];
  for (const f of now) f(s * 1000);
});
const button = (name: RegExp | string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const match = () => screen.getByRole("checkbox", { name: "Match original volume" }) as HTMLInputElement;

async function record() {
  const projects = new FakeProjects();
  projects.rows = [PILOT];
  projects.scripts.p = SCRIPT;
  const takes = new FakeTakes();
  takes.lines.p = SCRIPT.lines.map(({ id, startMs, endMs }) => ({ id, startMs, endMs }));
  takes.seed("p", "a", "recorded", 10_000);
  const mic = new FakeMic("allowed");
  render(<RecordScreen project={PILOT} projects={projects} takes={takes} mic={mic} onDone={() => {}} />);
  await waitFor(() => expect(document.querySelector("audio[data-take]")).toBeTruthy());
  await waitFor(() => expect(button(/^Retake/).disabled).toBe(false));
  return takes;
}

describe("Retake", () => {
  it("takes the take away and starts nothing; Record is the main button again", async () => {
    const takes = await record();
    expect(button(/^Retake/).className).toBe("btn");
    fireEvent.click(button(/^Retake/));
    await waitFor(() => expect(button(/^Record/).className).toBe("btn pri"));
    expect(takes.calls).toContain("clear a");
    expect(played).toEqual([]);
    expect(screen.queryByRole("timer")).toBeNull();
    expect(screen.getByText("Not recorded")).toBeTruthy();
    expect(screen.getByText("2 left")).toBeTruthy();
    expect(button(/^Next line/).disabled).toBe(true);
    // Preview has no take in it.
    fireEvent.click(button(/^Preview/));
    tick(10.5); tick(11.5);
    expect(played).toEqual(["video"]);
    fireEvent.click(button(/^Stop/));
    // Record records.
    fireEvent.click(button(/^Record/));
    tick(7); tick(10); tick(13);
    await waitFor(() => expect(takes.saved).toHaveLength(1));
  });

  it("R does the same, and held down it doesn't go on to record", async () => {
    await record();
    fireEvent.keyDown(document.body, { key: "r" });
    await waitFor(() => expect(button(/^Record/)).toBeTruthy());
    fireEvent.keyDown(document.body, { key: "r", repeat: true });
    expect(played).toEqual([]);
    fireEvent.keyDown(document.body, { key: "r" });
    expect(played).toEqual(["video"]);
  });

  it("by accident is put right from Takes", async () => {
    const takes = await record();
    expect(button("Takes").disabled).toBe(true);
    fireEvent.click(button(/^Retake/));
    await waitFor(() => expect(button("Takes").disabled).toBe(false));
    fireEvent.click(button("Takes"));
    const menu = within(screen.getByRole("dialog", { name: "Takes" }));
    expect(menu.queryByRole("button", { name: "Current take" })).toBeNull();
    fireEvent.click(menu.getByRole("button", { name: "Use take 1" }));
    await waitFor(() => expect(button(/^Retake/)).toBeTruthy());
    expect(takes.calls).toContain("use a 1");
  });
});

describe("Match original volume", () => {
  it("is off during a Preview", async () => {
    await record();
    expect(match().disabled).toBe(false);
    fireEvent.click(button(/^Preview/));
    expect(match().disabled).toBe(true);
    fireEvent.click(button(/^Stop/));
    expect(match().disabled).toBe(false);
  });

  it("is dimmed with its label while it's off", () => {
    expect(readFileSync("client/ui/src/components/app.css", "utf8")).toContain(".rec-normalize:has(:disabled){opacity:.45}");
  });
});

describe("A player's Retake", () => {
  const rec = (n: number) => ({ rate: 48_000, samples: new Float32Array(n) });
  const setup = () => {
    const sent: number[] = [];
    const t = new PartyTakes([{ id: "1", startMs: 0, endMs: 1000 }], (_l, _at, r) => { sent.push(r.samples.length); });
    return { t, sent };
  };

  it("leaves the line to do, also when the host has the take, and the take can be used again", async () => {
    const { t, sent } = setup();
    await t.save("", "1", 0, rec(1));
    await t.keep("", "1");
    t.setKept(["1"]);
    expect((await t.clear("", "1"))[0]).toMatchObject({ state: "todo", number: null, previous: [{ number: 1 }] });
    expect((await t.use("", "1", 1))[0]).toMatchObject({ state: "recorded", number: 1, previous: [] });
    await t.keep("", "1");
    expect(sent).toEqual([1, 1]);
  });

  it("works on a take the host has from before a reload, whose sound isn't here", async () => {
    const { t } = setup();
    t.setKept(["1"]);
    expect((await t.list())[0].state).toBe("kept");
    expect((await t.clear("", "1"))[0].state).toBe("todo");
    // The host says again which lines it has.
    t.setKept(["1"]);
    expect((await t.list())[0].state).toBe("todo");
  });

  it("never loses the take it cleared last", async () => {
    const { t } = setup();
    for (let n = 1; n <= 6; n++) await t.save("", "1", 0, rec(n));
    await t.use("", "1", 1);
    expect((await t.clear("", "1"))[0].previous.map((p) => p.number)).toEqual([6, 5, 4, 3, 1]);
    expect((await t.save("", "1", 0, rec(7)))[0]).toMatchObject({ number: 7, previous: [6, 5, 4, 3, 1].map((number) => ({ number })) });
  });
});
