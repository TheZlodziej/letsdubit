// Jakub, 17 Dec 23:54: "need an option to change mic while dubbing" and "preview microphone in lobby while waiting for start".
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RecordScreen } from "../../client/ui/src/features/record/RecordScreen";
import { PlayerLobby } from "../../client/ui/src/features/player/PlayerLobby";
import type { Project, Script } from "../../client/ui/src/ports";
import { FakeMic, FakeProjects, FakeTakes, PLAYER_IDLE } from "./fakes/platform";
import { choose } from "./fakes/select";

const PILOT: Project = { id: "p", name: "Pilot", lengthMs: 30_000, editedMs: Date.now(), state: "ready", percent: null };
const SCRIPT: Script = { characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }], lines: [{ id: "a", character: "v", startMs: 1_200, endMs: 2_000, text: "Hold the course." }] };

beforeEach(() => {
  // Room for 160 waveform bars (DUB-95).
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(640);
  vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("Changing the mic while dubbing (DUB-33)", () => {
  it("Record has a Microphone picker; a new pick opens that mic and is remembered", async () => {
    const projects = new FakeProjects();
    projects.rows = [PILOT];
    projects.scripts.p = SCRIPT;
    const takes = new FakeTakes();
    takes.lines.p = [{ id: "a", startMs: 1_200, endMs: 2_000 }];
    const mic = new FakeMic("allowed");
    const picked = vi.fn();
    render(<RecordScreen project={PILOT} projects={projects} takes={takes} mic={mic} deviceId="usb" onMic={picked} onDone={() => {}} />);
    await waitFor(() => expect(mic.opened).toEqual(["usb"]));
    await choose(() => screen.getByLabelText("Microphone"), "built-in");
    await waitFor(() => expect(mic.opened.at(-1)).toBe("built-in"));
    expect(picked).toHaveBeenCalledWith("built-in", "Built-in microphone");
  });
});

describe("Trying the mic in the lobby (DUB-33)", () => {
  it("a player can test their mic while waiting for the start", async () => {
    const port = new FakeMic("allowed");
    const mic = { state: "allowed" as const, devices: port.list, device: null, name: null, away: null, choose: () => {}, retry: () => {}, level: 0.4, port };
    render(<PlayerLobby view={{ ...PLAYER_IDLE, status: "joined", code: "KXR-428", name: "Ola", me: 1, hostName: "Jakub", people: [], roles: [] }} mic={mic} onAgain={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Record" }));
    await act(async () => {});
    expect(port.recording).toBe(true);
  });
});

// Jakub, 17 Dec 23:54: "no original waveform preview in the web when someone joins a party".
describe("A player's Original waveform (DUB-33)", () => {
  it("comes from the line's clip", async () => {
    const projects = new FakeProjects();
    projects.scripts.p = SCRIPT;
    const takes = new FakeTakes();
    takes.lines.p = [{ id: "a", startMs: 1_200, endMs: 2_000 }];
    const loud = new Uint8Array(500).fill(200);
    render(<RecordScreen project={PILOT} projects={projects} takes={takes} mic={new FakeMic("allowed")} onDone={() => {}}
      clips={() => ({ url: "clip://a", leadMs: 1_000, peaks: () => Promise.resolve(loud) })} />);
    const bars = () => [...document.querySelectorAll('[data-track="original"] .rec-wave > span')] as HTMLElement[];
    await waitFor(() => expect(bars().filter((b) => parseFloat(b.style.height) > 20).length).toBeGreaterThan(100));
  });
});
