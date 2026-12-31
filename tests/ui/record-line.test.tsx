// DUB-11: recording a line alone: Dub alone, countdown, auto-stop, preview, move, keep or redo.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../client/ui/src/App";
import { RecordScreen } from "../../client/ui/src/features/record/RecordScreen";
import type { MicState, Project, Script } from "../../client/ui/src/ports";
import { desktop, FakeMic, FakeProjects, FakeTakes } from "./fakes/platform";
import { retake } from "./fakes/still";
import { choose, optionsOf } from "./fakes/select";
import { startSolo } from "./fakes/play";

const PILOT: Project = { id: "p", name: "Pilot", lengthMs: 30_000, editedMs: Date.now(), state: "ready", percent: null };
const SCRIPT: Script = {
  characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }, { id: "b", name: "Bolt", colour: "#E5484D" }],
  // Stored out of order: the screen lists them by time.
  lines: [
    { id: "b", character: "b", startMs: 10_000, endMs: 12_000, text: "Nobody touches the map but me." },
    { id: "a", character: "v", startMs: 1_200, endMs: 2_000, text: "Hold the course, Bolt." },
    { id: "c", character: "v", startMs: 20_000, endMs: 21_500, text: "Seal it and keep moving." },
  ],
};

let frames: FrameRequestCallback[] = [];
let played: HTMLMediaElement[] = [];

beforeEach(() => {
  frames = [];
  played = [];
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => { frames.push(cb); return frames.length; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) { played.push(this); return Promise.resolve(); });
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function setup(opts: { mic?: MicState; seed?: (t: FakeTakes) => void } = {}) {
  const projects = new FakeProjects();
  projects.rows = [PILOT];
  projects.scripts.p = SCRIPT;
  const takes = new FakeTakes();
  takes.lines.p = SCRIPT.lines.map(({ id, startMs, endMs }) => ({ id, startMs, endMs }));
  opts.seed?.(takes);
  const mic = new FakeMic(opts.mic ?? "allowed");
  const done = vi.fn();
  const settings = vi.fn();
  render(<RecordScreen project={PILOT} projects={projects} takes={takes} mic={mic} onDone={done} />);
  return { projects, takes, mic, done, settings };
}

const video = () => screen.getByLabelText("Pilot video") as HTMLVideoElement;
const list = () => screen.getByRole("navigation", { name: "Your lines" });
const items = () => within(list()).getAllByRole("button");
const current = () => items().find((b) => b.getAttribute("aria-current") === "step")!;
const button = (name: string | RegExp) => screen.getByRole("button", { name });
/** The video plays on to `s` seconds: the screen's frame loop sees the new time. */
const tick = (s: number) => act(() => {
  video().currentTime = s;
  const now = frames;
  frames = [];
  for (const f of now) f(s * 1000);
});
const take = () => document.querySelector("audio[data-take]") as HTMLAudioElement | null;

async function ready(opts?: Parameters<typeof setup>[0]) {
  const s = setup(opts);
  await waitFor(() => expect(items()).toHaveLength(3));
  return s;
}

/** Picks line b (0:10.0â€“0:12.0) and records it to the end. */
async function recordB(s: Awaited<ReturnType<typeof ready>>) {
  fireEvent.click(items()[1]);
  fireEvent.click(button(/^Record/));
  tick(7); tick(10); tick(13);
  await waitFor(() => expect(s.takes.saved).toHaveLength(1));
}

describe("Dub alone (DUB-11 AC1)", () => {
  it("is on for a project with lines and opens the Record screen with every line in time order", async () => {
    const d = desktop();
    const takes = new FakeTakes();
    const mic = new FakeMic();
    d.projects.rows = [PILOT];
    d.projects.scripts.p = SCRIPT;
    takes.lines.p = SCRIPT.lines.map(({ id, startMs, endMs }) => ({ id, startMs, endMs }));
    takes.seed("p", "a", "kept", 1_200);
    render(<App platform={{ ...d.platform, takes, mic }} />);
    await startSolo();
    await choose(() => screen.getByLabelText("Project"), "p");
    const dub = await screen.findByRole("button", { name: "Start recording" });
    await waitFor(() => expect((dub as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(dub);
    // Every game starts clean now (Jakub, 17 Dec 22:24): the take from before is cleared.
    await waitFor(() => expect(items()).toHaveLength(3));
    expect(items().map((b) => b.textContent)).toEqual([
      expect.stringContaining("Hold the course"), expect.stringContaining("Nobody touches"), expect.stringContaining("Seal it"),
    ]);
    // The first line without a kept take (DUB-26); the seeded take was cleared, so that's the first line.
    expect(current().textContent).toContain("Hold the course");
    expect(screen.getByText("Singleplayer", { selector: "header *" })).toBeTruthy();
  });

  it("is off for a project without lines and says why", async () => {
    const d = desktop();
    d.projects.rows = [PILOT];
    d.projects.scripts.p = { characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }], lines: [] };
    render(<App platform={{ ...d.platform, takes: new FakeTakes(), mic: new FakeMic() }} />);
    await startSolo();
    await choose(() => screen.getByLabelText("Project"), "p");
    const dub = await screen.findByRole("button", { name: "Start recording" }) as HTMLButtonElement;
    await waitFor(() => expect(dub.title).toBe("Find or add lines first."));
    expect(dub.disabled).toBe(true);
  });
});

describe("Ready (DUB-11)", () => {
  it("stands at the picked line with nothing recorded", async () => {
    await ready();
    expect(current().textContent).toContain("Hold the course");
    expect(screen.getByText("Not recorded")).toBeTruthy();
    expect(screen.getByText("3 left")).toBeTruthy(); // Was "0 of 3 kept" (changed by DUB-33, Jakub 17 Dec 23:54)
    // Preview plays the line before anything is recorded (Jakub, 17 Dec 00:49).
    expect((button(/^Preview/) as HTMLButtonElement).disabled).toBe(false);
    expect((button(/^Next line/) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(items()[1]);
    expect(current().textContent).toContain("Nobody touches");
    expect(video().currentTime).toBe(10);
  });
});

describe("Record (DUB-11 AC2)", () => {
  it("plays from 3 s before the line, counts 3, 2, 1, and records from the line's start", async () => {
    const s = await ready();
    fireEvent.click(items()[1]);
    fireEvent.click(button(/^Record/));
    expect(video().currentTime).toBe(7);
    expect(played).toContain(video());
    tick(7.2);
    expect(screen.getByRole("timer", { name: "Countdown" }).textContent).toBe("3");
    tick(8.4);
    expect(screen.getByRole("timer", { name: "Countdown" }).textContent).toBe("2");
    tick(9.6);
    expect(screen.getByRole("timer", { name: "Countdown" }).textContent).toBe("1");
    expect(s.mic.recording).toBe(false);
    tick(10);
    expect(screen.queryByRole("timer", { name: "Countdown" })).toBeNull();
    expect(s.mic.recording).toBe(true);
    expect(screen.getByText("REC")).toBeTruthy();
  });

  it("R records too; a line near the start counts from 3 on the first frame", async () => {
    await ready();
    fireEvent.keyDown(document.body, { key: "r" });
    expect(video().currentTime).toBe(0);
    // Was a shorter countdown, from 2 (changed by DUB-100, Jakub 23 Dec): full-countdown.test.tsx.
    expect(screen.getByRole("timer", { name: "Countdown" }).textContent).toBe("3");
  });

  // 15 dB down, as Export has it: this project has no separate voices.
  it("the original voice is quieter while recording the line", async () => {
    await ready();
    fireEvent.click(items()[1]);
    fireEvent.click(button(/^Record/));
    tick(8);
    expect(video().volume).toBe(1);
    tick(10.5);
    expect(video().volume).toBeCloseTo(0.178, 3);
  });
});

describe("Auto-stop (DUB-11 AC3)", () => {
  it("stops 1 s after the line and shows the take where it was recorded", async () => {
    const s = await ready();
    fireEvent.click(items()[1]);
    fireEvent.click(button(/^Record/));
    tick(7); tick(10); tick(12.5);
    expect(s.mic.recording).toBe(true);
    tick(13);
    await waitFor(() => expect(s.takes.saved).toHaveLength(1));
    expect(s.mic.recording).toBe(false);
    expect(s.takes.saved[0]).toMatchObject({ line: "b", startMs: 10_000 });
    expect(s.takes.saved[0].recording.rate).toBe(48_000);
    expect(screen.queryByText("Not recorded")).toBeNull();
    expect(button(/^Retake/)).toBeTruthy();
    expect(within(current()).getByRole("img").getAttribute("aria-label")).toBe("Recorded, saved when you go to the next line");
  });
});

describe("Stop (DUB-11 AC4)", () => {
  // Stop during the recording ends the take and keeps it (Jakub, 17 Dec 00:49): record-feedback.test.tsx.
  it("Stop during the countdown keeps nothing", async () => {
    const s = await ready();
    fireEvent.click(items()[1]);
    fireEvent.click(button(/^Record/));
    tick(8);
    fireEvent.click(button(/^Stop/));
    expect(button(/^Record/)).toBeTruthy();
    fireEvent.click(button(/^Record/));
    tick(8.5);
    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(s.mic.recording).toBe(false));
    expect(s.takes.saved).toHaveLength(0);
    expect(screen.getByText("Not recorded")).toBeTruthy();
    expect(current().textContent).toContain("Nobody touches");
  });
});

describe("Preview (DUB-11 AC5)", () => {
  it("plays from the pre-roll with the take in place of the original voice", async () => {
    const s = await ready();
    await recordB(s);
    played = [];
    fireEvent.click(button(/^Preview/));
    expect(video().currentTime).toBe(7);
    await waitFor(() => expect(take()?.getAttribute("src")).toBe("take://p/b/1"));
    tick(9);
    expect(played).not.toContain(take());
    tick(10);
    expect(played).toContain(take());
    expect(video().volume).toBeCloseTo(0.178, 3);
    tick(13.5);
    expect(video().volume).toBe(1);
  });

  it("Space previews too", async () => {
    const s = await ready();
    await recordB(s);
    fireEvent.keyDown(document.body, { key: " " });
    expect(video().currentTime).toBe(7);
  });
});

describe("Move take start (DUB-11 AC6)", () => {
  it("moves the take by 0.1 s, says how far in amber, and Reset puts it back", async () => {
    const s = await ready();
    await recordB(s);
    const group = screen.getByRole("group", { name: "Move take start" });
    const out = () => group.querySelector("input")!;
    expect(out().value).toBe("0.00 s");
    expect(out().hasAttribute("data-moved")).toBe(false);
    fireEvent.click(within(group).getByRole("button", { name: "Move take 0.1 seconds later" }));
    await waitFor(() => expect(out().value).toBe("+0.10 s"));
    expect(out().hasAttribute("data-moved")).toBe(true);
    fireEvent.keyDown(document.body, { key: "," });
    fireEvent.keyDown(document.body, { key: "," });
    await waitFor(() => expect(out().value).toBe("−0.10 s"));
    // Regression, Jakub, 23 Dec: "the reset button should be an icon as mentioned in the design doc". Use default, off on the default.
    const revert = within(group).getByRole("button", { name: "Use default" }) as HTMLButtonElement;
    expect([revert.textContent, revert.title, revert.disabled]).toEqual(["", "Use default", false]);
    expect(revert.querySelector("svg")).toBeTruthy();
    expect(screen.queryByText("Reset")).toBeNull();
    fireEvent.click(revert);
    await waitFor(() => expect(out().value).toBe("0.00 s"));
    expect(revert.disabled).toBe(true);
    expect(s.takes.calls.filter((c) => c.startsWith("move"))).toEqual(["move b 100", "move b 0", "move b -100", "move b 0"]);
  });

  it("Preview plays the moved take later", async () => {
    const s = await ready();
    await recordB(s);
    fireEvent.click(screen.getByRole("button", { name: "Move take 0.1 seconds later" }));
    fireEvent.click(screen.getByRole("button", { name: "Move take 0.1 seconds later" }));
    await waitFor(() => expect(s.takes.calls).toContain("move b 200"));
    fireEvent.click(button(/^Preview/));
    played = [];
    tick(10.1);
    expect(played).not.toContain(take());
    tick(10.2);
    expect(played).toContain(take());
  });
});

describe("Retake (DUB-11 AC7)", () => {
  it("records again and replaces the take", async () => {
    const s = await ready();
    await recordB(s);
    fireEvent.click(await retake());
    expect(video().currentTime).toBe(7);
    tick(7); tick(10); tick(13);
    await waitFor(() => expect(s.takes.saved).toHaveLength(2));
    expect(s.takes.saved.map((t) => t.line)).toEqual(["b", "b"]);
  });
});

describe("Next line (DUB-11 AC8)", () => {
  it("keeps the take, ticks the line and picks the next one to do", async () => {
    const s = await ready();
    await recordB(s);
    fireEvent.keyDown(document.body, { key: "Enter" });
    await waitFor(() => expect(s.takes.calls).toContain("keep b"));
    await waitFor(() => expect(screen.getByText("2 left")).toBeTruthy());
    expect(within(items()[1]).getByRole("img").getAttribute("aria-label")).toBe("Saved");
    // One character at a time (Jakub, 17 Dec 00:49): Bolt has no more lines, so Vela's first one to do.
    expect(current().textContent).toContain("Hold the course");
  });

  it("on the last line to do the button says Finish and goes back to the Lobby", async () => {
    const s = await ready({ seed: (t) => { t.seed("p", "a", "kept", 1_200); t.seed("p", "c", "kept", 20_000); } });
    expect(current().textContent).toContain("Nobody touches");
    tick(0);
    fireEvent.click(button(/^Record/));
    tick(7); tick(10); tick(13);
    await waitFor(() => expect(s.takes.saved).toHaveLength(1));
    fireEvent.click(button(/^Finish\s*Enter$/));
    await waitFor(() => expect(s.done).toHaveBeenCalled());
    expect(s.takes.calls).toContain("keep b");
  });
});

describe("Leave for later (DUB-11 AC9)", () => {
  it("flags the line and moves on; keeping a take takes the flag away", async () => {
    const s = await ready();
    fireEvent.click(items()[1]);
    fireEvent.keyDown(document.body, { key: "l" });
    await waitFor(() => expect(s.takes.calls).toContain("later b true"));
    await waitFor(() => expect(within(items()[1]).getByRole("img").getAttribute("aria-label")).toBe("Left for later"));
    // One character at a time: Bolt has no more lines, so Vela's first one to do.
    expect(current().textContent).toContain("Hold the course");
    fireEvent.click(items()[1]);
    fireEvent.click(button(/^Record/));
    tick(7); tick(10); tick(13);
    await waitFor(() => expect(s.takes.saved).toHaveLength(1));
    fireEvent.click(button(/^Next line/));
    await waitFor(() => expect(within(items()[1]).getByRole("img").getAttribute("aria-label")).toBe("Saved"));
  });
});

describe("Coming back (DUB-11 AC10)", () => {
  it("shows what was kept, flagged and moved last time", async () => {
    await ready({ seed: (t) => { t.seed("p", "a", "kept", 1_200, -100); t.seed("p", "c", "later"); } });
    expect(screen.getByText("2 left")).toBeTruthy();
    expect(within(items()[0]).getByRole("img").getAttribute("aria-label")).toBe("Saved");
    expect(within(items()[2]).getByRole("img").getAttribute("aria-label")).toBe("Left for later");
    fireEvent.click(items()[0]);
    expect(screen.getByRole("group", { name: "Move take start" }).querySelector("input")!.value).toBe("−0.10 s");
  });
});

/** Jakub, 21 Dec 16:11: "Make this an option when recording a line next to Move take start (add a split in the middle and
 *  make Match original volume checkbox)". */
describe("Match original volume (DUB-64)", () => {
  const box = () => screen.getByRole("checkbox", { name: "Match original volume" }) as HTMLInputElement;

  it("sits after Move take start, past a divider, and is on for the first take", async () => {
    await ready();
    const group = screen.getByRole("group", { name: "Move take start" });
    // Use default is in Move take start's field; the divider comes after it.
    const split = group.nextElementSibling!;
    expect(split.className).toBe("vline");
    expect(split.nextElementSibling!.contains(box())).toBe(true);
    expect(within(group).queryByRole("checkbox")).toBeNull();
    expect(box().checked).toBe(true);
  });

  it("off before recording: the take is saved as recorded, and the next one too", async () => {
    const s = await ready();
    fireEvent.click(box());
    expect(box().checked).toBe(false);
    expect(s.takes.calls.some((c) => c.startsWith("normalize"))).toBe(false);
    await recordB(s);
    expect(s.takes.saved[0].normalize).toBe(false);
    expect(box().checked).toBe(false);
  });

  it("turned on or off for a take already recorded changes that take", async () => {
    const s = await ready();
    await recordB(s);
    expect(s.takes.saved[0].normalize).toBe(true);
    expect(box().checked).toBe(true);
    fireEvent.click(box());
    await waitFor(() => expect(s.takes.calls).toContain("normalize b false"));
    await waitFor(() => expect(box().checked).toBe(false));
    fireEvent.click(box());
    await waitFor(() => expect(s.takes.calls).toContain("normalize b true"));
  });
});

describe("Mic blocked or missing (DUB-11 AC11)", () => {
  it.each([
    ["blocked" as const, "The microphone is blocked."],
    ["missing" as const, "No microphone was found."],
  ])("%s: Record is off and the footer says why, with Try again (DUB-148)", async (state, text) => {
    const s = await ready({ mic: state });
    await waitFor(() => expect(screen.getByText(text)).toBeTruthy());
    expect((button(/^Record/) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(document.body, { key: "r" });
    expect(s.mic.recording).toBe(false);
    s.mic.state = "allowed";
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect((button(/^Record/) as HTMLButtonElement).disabled).toBe(false));
    expect(screen.queryByText(text)).toBeNull();
  });
});

describe("Lines changed after their take (DUB-11 AC12)", () => {
  it("a moved line asks to be recorded again", async () => {
    await ready({ seed: (t) => t.seed("p", "b", "moved", 9_000) });
    expect(within(items()[1]).getByRole("img").getAttribute("aria-label")).toBe("Times changed, record again");
    expect(screen.getByText("3 left")).toBeTruthy(); // Was "0 of 3 kept" (changed by DUB-33, Jakub 17 Dec 23:54)
  });
});

describe("Couldn't save the take (DUB-11)", () => {
  it("says so in the footer and keeps the take on screen", async () => {
    const s = await ready();
    s.takes.failSave = true;
    fireEvent.click(items()[1]);
    fireEvent.click(button(/^Record/));
    tick(7); tick(10); tick(13);
    await waitFor(() => expect(screen.getByText("Failed to save the take because your disk is full.")).toBeTruthy());
  });
});

describe("Layout (Jakub, 16 Dec afternoon)", () => {
  it("\"P3 Record on design canvas, 'Your lines' should be on the right\": the list comes after the video", async () => {
    await ready();
    const stage = video().closest("main")!;
    // Later in the same row means to the right of the video.
    expect(stage.parentElement).toBe(list().closest(".rec-lines")!.parentElement);
    expect(stage.compareDocumentPosition(list()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
