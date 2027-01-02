// DUB-216. Jakub, 2 Jan: "I sometime have to refresh app on safari for the mic to start being picked up".
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { browserMic } from "../../client/ui/src/adapters/browser";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1";
const CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";

/** What each microphone asked for gives: the loudest sample, 0 for one that is on and gives nothing. */
let gives: number[] = [];
let tracks: { muted: boolean; stopped: boolean; give: number }[] = [];
let audios: FakeAudio[] = [];
let first = "running";
class FakeAudio {
  state = first;
  resumed = 0;
  onstatechange: (() => void) | null = null;
  constructor() { audios.push(this); }
  resume() { this.resumed++; return Promise.resolve(); }
  close() { this.state = "closed"; return Promise.resolve(); }
  createAnalyser() { return { fftSize: 4, getFloatTimeDomainData: (b: Float32Array) => b.fill(this.state === "running" ? tracks.at(-1)!.give : 0) }; }
  createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
}
const on = () => tracks.filter((t) => !t.stopped).length;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance", "requestAnimationFrame", "cancelAnimationFrame"] });
  gives = []; tracks = []; audios = []; first = "running";
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(IPHONE);
  vi.stubGlobal("AudioContext", FakeAudio);
  vi.stubGlobal("MediaRecorder", class { state = "inactive"; mimeType = "audio/mp4"; start() { this.state = "recording"; } stop() { this.state = "inactive"; } });
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: async () => {
        const track = { muted: false, stopped: false, give: gives.shift() ?? 0.1, stop() { this.stopped = true; } };
        tracks.push(track);
        return { getTracks: () => [track] };
      },
      enumerateDevices: async () => [],
    },
  });
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("Safari's microphone that is on but gives nothing", () => {
  it("is asked for again by itself", async () => {
    gives = [0, 0.1];
    const levels: number[] = [];
    const mic = browserMic("safari");
    const opened = mic.open(null, (l) => levels.push(l));
    await vi.advanceTimersByTimeAsync(2_000);
    expect(await opened).toBe("allowed");
    expect([tracks.length, on()]).toEqual([2, 1]);
    expect(levels.at(-1)).toBeGreaterThan(0);
    mic.close();
    expect(on()).toBe(0);
  });

  it("only once: one that is switched off gives nothing each time", async () => {
    gives = [0, 0, 0];
    const mic = browserMic("safari");
    const opened = mic.open(null, () => {});
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await opened).toBe("allowed");
    expect(tracks).toHaveLength(2);
    mic.close();
  });

  it("closed meanwhile, stays off", async () => {
    gives = [0, 0.1];
    const mic = browserMic("safari");
    void mic.open(null, () => {});
    await vi.advanceTimersByTimeAsync(500);
    mic.close();
    await vi.advanceTimersByTimeAsync(3_000);
    expect([tracks.length, on()]).toEqual([1, 0]);
  });

  it("one that works starts at once, and isn't asked for again", async () => {
    const mic = browserMic("safari");
    const opened = mic.open(null, () => {});
    await vi.advanceTimersByTimeAsync(0);
    expect(await opened).toBe("allowed");
    await vi.advanceTimersByTimeAsync(5_000);
    expect(mic.hold(true)).toBeNull();
    expect(tracks).toHaveLength(1);
    mic.close();
  });

  it.each(["muted", "silent", "interrupted"])("gone %s later, Record and Test mic turn it on anew", async (how) => {
    for (const use of ["record", "test"]) {
      tracks = []; audios = [];
      const mic = browserMic("safari");
      void mic.open(null, () => {});
      await vi.advanceTimersByTimeAsync(1_000);
      if (how === "muted") tracks[0].muted = true;
      if (how === "silent") tracks[0].give = 0;
      if (how === "interrupted") audios[0].state = "interrupted";
      await vi.advanceTimersByTimeAsync(2_000);
      if (use === "record") expect(mic.hold(true)).not.toBeNull(); else mic.startRecording();
      await vi.advanceTimersByTimeAsync(0);
      expect([use, tracks.length, on()]).toEqual([use, 2, 1]);
      mic.close();
    }
  });

  it("other browsers keep the one they have: theirs can ask each time", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(CHROME);
    gives = [0];
    const mic = browserMic("other");
    void mic.open(null, () => {});
    await vi.advanceTimersByTimeAsync(5_000);
    expect(mic.hold(true)).toBeNull();
    expect(tracks).toHaveLength(1);
    mic.close();
  });
});

it("sound that the phone stopped starts again by itself, or with a tap", async () => {
  const mic = browserMic("safari");
  void mic.open(null, () => {});
  await vi.advanceTimersByTimeAsync(0);
  const [audio] = audios;
  audio.state = "interrupted";
  audio.onstatechange?.();
  expect(audio.resumed).toBe(1);
  // A touch isn't enough for Safari, the click after it is.
  window.dispatchEvent(new Event("click"));
  expect(audio.resumed).toBe(2);
  mic.close();
  window.dispatchEvent(new Event("click"));
  expect(audio.resumed).toBe(2);
});
