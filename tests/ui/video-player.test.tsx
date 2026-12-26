// DUB-80, Jakub, 22 Dec 06:36: "Let's try with custom navigation so its all cohesive".
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VideoPlayer } from "../../client/ui/src/components/VideoPlayer";

let paused = true;
beforeEach(() => {
  paused = true;
  vi.spyOn(HTMLMediaElement.prototype, "paused", "get").mockImplementation(() => paused);
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(async function (this: HTMLMediaElement) { paused = false; fireEvent.play(this); });
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(function (this: HTMLMediaElement) { paused = true; fireEvent.pause(this); });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); localStorage.clear(); });

const video = () => screen.getByLabelText("Dubbed video") as HTMLVideoElement;
const btn = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const slider = (name: string) => screen.getByRole("slider", { name }) as HTMLInputElement;
/** The video says it is `seconds` long. */
const lasts = (seconds: number) => { Object.defineProperty(video(), "duration", { value: seconds, configurable: true }); fireEvent.durationChange(video()); };

describe("The app's own player (DUB-80)", () => {
  it("Play and Pause by the button, a click on the video and Space", () => {
    render(<VideoPlayer src="a.mp4" />);
    fireEvent.click(btn("Play"));
    expect(paused).toBe(false);
    fireEvent.click(video());
    expect(paused).toBe(true);
    fireEvent.keyDown(video(), { key: " " });
    expect(btn("Pause")).toBeTruthy();
    // A focused button takes Space itself: it isn't pressed twice.
    fireEvent.keyDown(btn("Mute"), { key: " " });
    expect(paused).toBe(false);
  });

  it("shows the time and length; Seek and the arrows move it, never past the ends", () => {
    render(<VideoPlayer src="a.mp4" />);
    lasts(125);
    video().currentTime = 15.7;
    fireEvent.timeUpdate(video());
    expect(screen.getByText("0:15")).toBeTruthy();
    expect(screen.getByText("2:05")).toBeTruthy();
    fireEvent.change(slider("Seek"), { target: { value: "60" } });
    expect(video().currentTime).toBe(60);
    fireEvent.keyDown(video(), { key: "ArrowRight" });
    expect(video().currentTime).toBe(65);
    fireEvent.keyDown(slider("Seek"), { key: "ArrowLeft" });
    expect(video().currentTime).toBe(60);
    fireEvent.keyDown(slider("Volume"), { key: "ArrowLeft" });
    expect(video().currentTime).toBe(60);
    video().currentTime = 2;
    fireEvent.keyDown(video(), { key: "ArrowLeft" });
    expect(video().currentTime).toBe(0);
  });

  it("volume is remembered, and stays for the next video", () => {
    const { rerender, unmount } = render(<VideoPlayer src="a.mp4" />);
    fireEvent.change(slider("Volume"), { target: { value: "0.4" } });
    fireEvent.click(btn("Mute"));
    rerender(<VideoPlayer src="b.mp4" />);
    expect([video().volume, video().muted]).toEqual([0.4, true]);
    unmount();
    render(<VideoPlayer src="c.mp4" />);
    expect([video().volume, video().muted]).toEqual([0.4, false]);
  });

  it("Full screen takes the whole player, so the app's bar is there too, and the bar goes when the mouse rests", async () => {
    vi.useFakeTimers();
    let full: Element | null = null;
    const change = () => document.dispatchEvent(new Event("fullscreenchange"));
    const own = { fullscreenEnabled: { value: true }, fullscreenElement: { get: () => full }, exitFullscreen: { value: async () => { full = null; change(); } } };
    for (const [k, v] of Object.entries(own)) Object.defineProperty(document, k, { ...v, configurable: true });
    HTMLElement.prototype.requestFullscreen = async function () { full = this; change(); };
    try {
      render(<VideoPlayer src="a.mp4" />);
      const box = document.querySelector(".player")!;
      await act(async () => { fireEvent.click(btn("Full screen")); });
      expect(full).toBe(box);
      fireEvent.click(video());
      act(() => { vi.advanceTimersByTime(3000); });
      expect(box.hasAttribute("data-idle")).toBe(true);
      fireEvent.mouseMove(box);
      expect(box.hasAttribute("data-idle")).toBe(false);
      await act(async () => { fireEvent.keyDown(video(), { key: "f" }); });
      expect(full).toBeNull();
      expect(btn("Full screen")).toBeTruthy();
    } finally {
      for (const k of Object.keys(own)) delete (document as unknown as Record<string, unknown>)[k];
      delete (HTMLElement.prototype as { requestFullscreen?: unknown }).requestFullscreen;
    }
  });

  it("a video that can't be played says so, and the next one is tried afresh", () => {
    const next = vi.fn();
    const { rerender } = render(<VideoPlayer src="a.mp4" list={{ next }} />);
    fireEvent.error(video());
    expect(screen.getByRole("alert").textContent).toBe("This video can't be played.");
    expect(btn("Play").disabled).toBe(true);
    fireEvent.click(btn("Next video"));
    expect(next).toHaveBeenCalled();
    rerender(<VideoPlayer src="b.mp4" list={{ next }} />);
    expect(video().getAttribute("src")).toBe("b.mp4");
  });

  it("Subtitles only where there are some, and can be turned off", () => {
    const { rerender } = render(<VideoPlayer src="a.mp4" />);
    expect(screen.queryByRole("button", { name: "Subtitles" })).toBeNull();
    rerender(<VideoPlayer src="a.mp4" subtitles="a.vtt" />);
    expect(btn("Subtitles").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(btn("Subtitles"));
    expect(btn("Subtitles").getAttribute("aria-pressed")).toBe("false");
  });

  it("on a phone Seek gets the volume slider's room", () => {
    const css = readFileSync(resolve(__dirname, "../../client/ui/src/components/app.css"), "utf8");
    expect(css).toMatch(/@media \(max-width:600px\)\{\.player \[aria-label=Volume\],\.player \[data-volume\]\{display:none\}\}/);
  });

  it("no screen shows a video with the browser's own controls", () => {
    const src = resolve(__dirname, "../../client/ui/src");
    const files = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? files(p) : p.endsWith(".tsx") ? [p] : []; });
    expect(files(src).filter((f) => /<video[^>]*\scontrols/.test(readFileSync(f, "utf8")))).toEqual([]);
  });
});
