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
  await press("Record");
  await press("Stop");
  return shown;
}

describe("Testing the microphone", () => {
  const buttons = () => screen.getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent);

  // Jakub, 23 Dec 18:19: "(record), (stop), (play/pause) (reset)" and "only clickable buttons are available".
  it("goes Record, Stop, then Play and Reset, and Reset goes back to Record without recording", async () => {
    const { mic } = show();
    expect(buttons()).toEqual(["Record"]);
    await press("Record");
    expect(buttons()).toEqual(["Stop"]);
    await press("Stop");
    expect(buttons()).toEqual(["Play", "Reset"]);
    expect(mic.playing).toBe(false);
    await press("Play");
    expect(buttons()).toEqual(["Pause", "Reset"]);
    await press("Reset");
    expect(buttons()).toEqual(["Record"]);
    expect([mic.playing, mic.recording]).toEqual([false, false]);
    expect(document.activeElement).toBe(button("Record"));
    expect(document.querySelector("button:disabled")).toBeNull();
  });

  it("plays only once, then can be played again from the start", async () => {
    const { mic } = await recorded();
    await press("Play");
    mic.position = 0.9;
    await pass(200);
    await act(async () => mic.ended!());
    expect(buttons()).toEqual(["Play", "Reset"]);
    expect(fill("Play")).toBe(0);
    await press("Play");
    expect(mic.playing).toBe(true);
  });

  it("stops by itself after 10 seconds, once", async () => {
    const { mic } = show();
    const stop = vi.spyOn(mic, "stopRecording");
    await press("Record");
    await pass(9_800);
    expect(mic.recording).toBe(true);
    await pass(400);
    expect(buttons()).toEqual(["Play", "Reset"]);
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("has no time: the button's fill shows it", async () => {
    const { mic, container } = show();
    await press("Record");
    await pass(4_000);
    expect(fill("Stop")).toBeCloseTo(40, 0);
    expect(container.textContent).not.toMatch(/\d:\d\d/);
    await press("Stop");
    await press("Play");
    mic.position = 0.6;
    await pass(200);
    expect(fill("Pause")).toBe(60);
    expect(container.textContent).not.toMatch(/\d:\d\d/);
  });

  // Jakub, 23 Dec 18:28: "just say Play Pause ... nice if that button stayed the same width throughout".
  it("says Record, Stop, Play and Pause in words on one button; Reset is an icon with a name on hover", async () => {
    show();
    const one = button("Record");
    const says = (name: string, is: string) => {
      expect(button(name)).toBe(one);
      expect(one.textContent).toBe(name);
      expect(one.className).toBe("btn");
      expect(one.querySelector("svg")?.getAttribute("data-icon")).toBe(is);
    };
    says("Record", "mic");
    await press("Record");
    says("Stop", "stop");
    await press("Stop");
    says("Play", "play");
    await press("Play");
    says("Pause", "pause");
    expect(button("Reset").textContent).toBe("");
    expect(button("Reset").title).toBe("Reset");
    expect(button("Reset").querySelector("svg")?.getAttribute("data-icon")).toBe("retry");
  });

  it("Hear myself pauses the playback, and playing or recording turns Hear myself off", async () => {
    const { mic } = await recorded();
    await press("Play");
    fireEvent.click(hear());
    expect([mic.monitoring, mic.playing]).toEqual([true, false]);
    await press("Play");
    expect([mic.monitoring, mic.playing]).toEqual([false, true]);
    expect(hear().getAttribute("aria-checked")).toBe("false");
    await press("Reset");
    fireEvent.click(hear());
    await press("Record");
    expect([mic.monitoring, mic.recording]).toEqual([false, true]);
  });

  it("is silent once the screen is left", async () => {
    const { mic, unmount } = await recorded();
    await press("Play");
    unmount();
    expect(mic.playing).toBe(false);
  });

  it("goes back to Record when nothing was recorded, and stays paused when it can't play", async () => {
    const { mic } = show();
    mic.seconds = 0;
    await press("Record");
    await press("Stop");
    expect(buttons()).toEqual(["Record"]);
    mic.seconds = 3;
    mic.refuse = true;
    await press("Record");
    await press("Stop");
    await press("Play");
    expect(buttons()).toEqual(["Play", "Reset"]);
  });

  it("the fill is drawn, and the button is as wide in every state", () => {
    const css = readFileSync("client/ui/src/components/app.css", "utf8");
    expect(css).toMatch(/\.btn\[data-fill\]\{[^}]*linear-gradient\([^}]*var\(--at\)/);
    expect(css).toMatch(/\.mic-test>\.btn:not\(\.sq\)\{[^}]*min-width:112px/);
  });
});

describe("The recording in the browser", () => {
  it("plays once, and goes on from where it was paused", async () => {
    const made: { loop: boolean; currentTime: number; play: () => Promise<void>; pause: () => void }[] = [];
    vi.stubGlobal("Audio", class {
      loop = false; currentTime = 0;
      constructor() { made.push(this); }
      play = vi.fn(async () => {});
      pause = vi.fn();
    });
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:test" }));
    const clip = await browserMic().stopRecording();
    await clip.play(() => {});
    made[0].currentTime = 2;
    clip.pause();
    await clip.play(() => {});
    expect(made).toHaveLength(1);
    expect(made[0].loop).toBe(false);
    expect(made[0].currentTime).toBe(2);
    expect(made[0].pause).toHaveBeenCalledTimes(1);
  });
});
