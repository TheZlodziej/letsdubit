// DUB-99. Jakub, 23 Dec: "the record and playback is confusing".
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { browserMic } from "../../client/ui/src/adapters/browser";
import { TestMic } from "../../client/ui/src/features/player/TestMic";
import { FakeMic } from "./fakes/platform";

beforeEach(() => { vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "performance"] }); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const button = (name: string) => screen.getByRole("button", { name });
const press = (name: string) => act(async () => { fireEvent.click(button(name)); });
const pass = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });
const hear = () => screen.getByRole("switch", { name: "Hear myself" });
const fill = (name: string) => parseFloat(button(name).style.getPropertyValue("--at"));

function show() {
  const mic = new FakeMic("allowed");
  return { mic, ...render(<TestMic port={mic} />) };
}
async function recorded() {
  const shown = show();
  await press("Test mic");
  await press("Stop");
  return shown;
}

describe("Test mic", () => {
  it("plays the recording as soon as it stops, until it's paused", async () => {
    const { mic } = await recorded();
    expect(mic.playing).toBe(true);
    await pass(60_000);
    expect(mic.playing).toBe(true);
    await press("Pause");
    expect(mic.playing).toBe(false);
    await press("Play back");
    expect(mic.playing).toBe(true);
  });

  it("stops by itself after 10 seconds, once", async () => {
    const { mic } = show();
    const stop = vi.spyOn(mic, "stopRecording");
    await press("Test mic");
    await pass(9_800);
    expect(mic.recording).toBe(true);
    await pass(400);
    expect(mic.playing).toBe(true);
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("has no time: the button's fill shows it", async () => {
    const { mic, container } = show();
    await press("Test mic");
    await pass(4_000);
    expect(fill("Stop")).toBeCloseTo(40, 0);
    expect(container.textContent).not.toMatch(/\d:\d\d/);
    await press("Stop");
    mic.position = 0.6;
    await pass(200);
    expect(fill("Pause")).toBe(60);
    expect(container.textContent).not.toMatch(/\d:\d\d/);
  });

  it("Play back, Pause and Record again are icons with a name on hover", async () => {
    await recorded();
    const icon = (name: string, is: string) => {
      expect(button(name).textContent).toBe("");
      expect(button(name).title).toBe(name);
      expect(button(name).className).toContain("sq");
      expect(button(name).querySelector("svg")?.getAttribute("data-icon")).toBe(is);
    };
    icon("Pause", "pause");
    icon("Record again", "retry");
    await press("Pause");
    icon("Play back", "play");
  });

  it("Record again stops the playback and records", async () => {
    const { mic } = await recorded();
    await press("Record again");
    expect(mic.playing).toBe(false);
    expect(mic.recording).toBe(true);
    expect(document.activeElement).toBe(button("Stop"));
  });

  it("Hear myself pauses the playback, and playing turns Hear myself off", async () => {
    const { mic } = await recorded();
    fireEvent.click(hear());
    expect([mic.monitoring, mic.playing]).toEqual([true, false]);
    await press("Play back");
    expect([mic.monitoring, mic.playing]).toEqual([false, true]);
    expect(hear().getAttribute("aria-checked")).toBe("false");
  });

  it("Hear myself turned on while recording goes off when the playback starts", async () => {
    const { mic } = show();
    await press("Test mic");
    fireEvent.click(hear());
    await press("Stop");
    expect([mic.monitoring, mic.playing]).toEqual([false, true]);
  });

  it("is silent once the screen is left, even while the recording is read", async () => {
    const playing = await recorded();
    playing.unmount();
    expect(playing.mic.playing).toBe(false);
    const { mic, unmount } = show();
    await press("Test mic");
    fireEvent.click(button("Stop"));
    unmount();
    await act(async () => {});
    expect(mic.playing).toBe(false);
  });

  it("goes back to Test mic when nothing was recorded, and stays paused when it can't play", async () => {
    const { mic } = show();
    mic.seconds = 0;
    await press("Test mic");
    await press("Stop");
    expect(mic.playing).toBe(false);
    mic.seconds = 3;
    mic.refuse = true;
    await press("Test mic");
    await press("Stop");
    expect(button("Play back")).toBeTruthy();
  });

  it("the fill is drawn, and Test mic and Stop are as wide as each other", () => {
    const css = readFileSync("client/ui/src/components/app.css", "utf8");
    expect(css).toMatch(/\.btn\[data-fill\]\{[^}]*linear-gradient\([^}]*var\(--at\)/);
    expect(css).toMatch(/\.mic-test>\.btn:not\(\.sq\)\{[^}]*min-width:110px/);
  });
});

describe("The recording in the browser", () => {
  it("loops, and goes on from where it was paused", async () => {
    const made: { loop: boolean; currentTime: number; play: () => Promise<void>; pause: () => void }[] = [];
    vi.stubGlobal("Audio", class {
      loop = false; currentTime = 0;
      constructor() { made.push(this); }
      play = vi.fn(async () => {});
      pause = vi.fn();
    });
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:test" }));
    const clip = await browserMic().stopRecording();
    await clip.play();
    made[0].currentTime = 2;
    clip.pause();
    await clip.play();
    expect(made).toHaveLength(1);
    expect(made[0].loop).toBe(true);
    expect(made[0].currentTime).toBe(2);
    expect(made[0].pause).toHaveBeenCalledTimes(1);
  });
});
