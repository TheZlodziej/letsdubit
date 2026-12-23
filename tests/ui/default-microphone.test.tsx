// Jakub, 23 Dec: "there is no option to change back to default microphone (not on macos, idk on windows)".
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../client/ui/src/App";
import { browserMicChoice } from "../../client/ui/src/adapters/browser";
import { RecordScreen } from "../../client/ui/src/features/record/RecordScreen";
import type { Project } from "../../client/ui/src/ports";
import { browser, FakeMic, FakeProjects, FakeTakes } from "./fakes/platform";
import { choose, optionsOf } from "./fakes/select";

const PILOT: Project = { id: "p", name: "Pilot", lengthMs: 30_000, editedMs: Date.now(), state: "ready", percent: null };
const picker = () => screen.getByLabelText("Microphone");

beforeEach(() => {
  vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); });

describe("Going back to the default microphone (DUB-98)", () => {
  it("Join a party, the lobbies, setup and Settings: it is the first option, opens the default and forgets the pick", async () => {
    const b = browser("KXR-428");
    b.micChoice.id = "built-in";
    render(<App platform={b.platform} />);
    await waitFor(() => expect(picker().textContent).toContain("Built-in microphone"));
    expect(optionsOf(picker)).toEqual(["Default microphone", "USB headset microphone", "Built-in microphone"]);
    await choose(picker, "");
    await waitFor(() => expect(b.mic.opened).toEqual(["built-in", null]));
    expect(b.micChoice.id).toBeNull();
    expect(picker().textContent).toContain("Default microphone");
  });

  it("Record: it is the first option, opens the default and forgets the pick", async () => {
    const projects = new FakeProjects();
    projects.rows = [PILOT];
    projects.scripts.p = { characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }], lines: [{ id: "a", character: "v", startMs: 1_200, endMs: 2_000, text: "Hold the course." }] };
    const takes = new FakeTakes();
    takes.lines.p = [{ id: "a", startMs: 1_200, endMs: 2_000 }];
    const mic = new FakeMic("allowed");
    const picked = vi.fn();
    render(<RecordScreen project={PILOT} projects={projects} takes={takes} mic={mic} deviceId="usb" onMic={picked} onDone={() => {}} onSettings={() => {}} />);
    await waitFor(() => expect(picker().textContent).toContain("USB headset microphone"));
    expect(optionsOf(picker)[0]).toBe("Default microphone");
    await choose(picker, "");
    await waitFor(() => expect(mic.opened).toEqual(["usb", null]));
    expect(picked).toHaveBeenCalledWith(null);
  });

  it("the saved pick is forgotten, not kept as an empty one", () => {
    const choice = browserMicChoice();
    choice.save("usb");
    expect(choice.load()).toBe("usb");
    choice.save(null);
    expect(choice.load()).toBeNull();
  });
});
