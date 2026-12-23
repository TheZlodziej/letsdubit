// Jakub, 22 Dec: what was wrong with recording (DUB-87).
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../client/ui/src/App";
import { browserMic } from "../../client/ui/src/adapters/browser";
import { matched, speech } from "../../client/ui/src/features/record/loudness";
import { PartyTakes } from "../../client/ui/src/features/record/partyTakes";
import { drawn } from "../../client/ui/src/features/record/peaks";
import { RecordScreen } from "../../client/ui/src/features/record/RecordScreen";
import type { Project, Script } from "../../client/ui/src/ports";
import { browser, FakeMic, FakeProjects, FakeTakes } from "./fakes/platform";
import { choose } from "./fakes/select";

const PILOT: Project = { id: "p", name: "Pilot", lengthMs: 30_000, editedMs: 0, state: "ready", percent: null };
const SCRIPT: Script = {
  characters: [{ id: "v", name: "Vela", colour: "#8B5CF6" }],
  lines: [{ id: "a", character: "v", startMs: 0, endMs: 2_000, text: "Hold the course." }, { id: "b", character: "v", startMs: 10_000, endMs: 12_000, text: "Seal it." }],
};

let frames: FrameRequestCallback[] = [];
beforeEach(() => {
  // Room for 160 waveform bars (DUB-95).
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(640);
  frames = [];
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => { frames.push(cb); return frames.length; });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const video = () => screen.getByLabelText("Pilot video") as HTMLVideoElement;
const tick = (s: number) => act(() => {
  video().currentTime = s;
  const now = frames;
  frames = [];
  for (const f of now) f(s * 1000);
});
const items = () => within(screen.getByRole("navigation", { name: "Your lines" })).getAllByRole("button");

async function record() {
  const projects = new FakeProjects();
  projects.rows = [PILOT];
  projects.scripts.p = SCRIPT;
  const takes = new FakeTakes();
  takes.lines.p = SCRIPT.lines.map(({ id, startMs, endMs }) => ({ id, startMs, endMs }));
  const mic = new FakeMic("allowed");
  render(<RecordScreen project={PILOT} projects={projects} takes={takes} mic={mic} onDone={() => {}} onSettings={() => {}} />);
  await waitFor(() => expect(items()).toHaveLength(2));
  await waitFor(() => expect(mic.level).not.toBeNull());
  return { takes, mic };
}

describe("Retake", () => {
  it("shows and plays the new take, even when it starts at the same time as the old one", async () => {
    const { takes } = await record();
    let n = 0;
    takes.audioUrl = async () => `take://${++n}`;
    const sound = () => document.querySelector("audio[data-take]")?.getAttribute("src");
    const waves = () => takes.calls.filter((c) => c === "waveform a").length;
    fireEvent.click(screen.getByRole("button", { name: /^Record/ }));
    tick(0); tick(3);
    await waitFor(() => expect(sound()).toBe("take://1"));
    expect(waves()).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: /^Retake/ }));
    tick(0); tick(3);
    await waitFor(() => expect(takes.saved).toHaveLength(2));
    expect(takes.saved[1].startMs).toBe(takes.saved[0].startMs);
    await waitFor(() => expect(sound()).toBe("take://2"));
    expect(waves()).toBe(2);
  });
});

describe("Original voice during your line", () => {
  it("turns the voice down in Preview before the first take", async () => {
    await record();
    fireEvent.click(items()[1]);
    fireEvent.change(screen.getByRole("slider", { name: "Original voice during your line" }), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: /^Preview/ }));
    tick(8);
    expect(video().volume).toBe(1);
    tick(10.5);
    expect(video().volume).toBe(0);
  });
});

describe("The waveform", () => {
  it("shows ordinary speech into a microphone while recording, not a flat line", async () => {
    const { mic } = await record();
    fireEvent.click(items()[1]);
    fireEvent.click(screen.getByRole("button", { name: /^Record/ }));
    tick(7); tick(10);
    act(() => mic.level!(0.2, 0.05));
    tick(10.2);
    const hs = [...document.querySelectorAll('[data-track="take"] [data-live] > span')].map((b) => parseFloat((b as HTMLElement).style.height));
    // Of 32 px; it was 3.5.
    expect(Math.max(...hs)).toBeGreaterThan(14);
  });

  it("is in decibels: silence at rest, full at the top, louder always taller", () => {
    expect(drawn(0)).toBe(0);
    expect(drawn(0.003)).toBe(0);
    expect(drawn(1)).toBe(1);
    expect(drawn(2)).toBe(1);
    expect(drawn(0.1)).toBeGreaterThan(drawn(0.05));
  });
});

describe("Normalize loudness in a player's Record", () => {
  const tone = (amp: number) => ({ rate: 16_000, samples: Float32Array.from({ length: 16_000 }, (_, i) => amp * Math.sin(i * 0.07)) });

  it("a quiet take is shown as loud as the original voice; the host is sent the recording as it was made", async () => {
    const sent: Float32Array[] = [];
    const t = new PartyTakes([], (_line, _at, rec) => { sent.push(rec.samples); });
    t.setLines([{ id: "1", startMs: 0, endMs: 1000 }], async () => speech(tone(0.4)));
    const rec = tone(0.05);
    await t.save("", "1", 0, rec);
    expect(Math.max(...await t.waveform("", "1"))).toBeCloseTo(0.4 * 255, -1);
    await t.normalize("", "1", false);
    expect(Math.max(...await t.waveform("", "1"))).toBeCloseTo(0.05 * 255, -1);
    await t.keep("", "1");
    expect(sent).toEqual([rec.samples]);
  });

  it("plays it that loud too, and again as recorded once it's off", async () => {
    const blobs: Blob[] = [];
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: (b: Blob) => { blobs.push(b); return `blob:${blobs.length}`; }, revokeObjectURL: () => {} }));
    const loudest = async (b: Blob) => {
      const bytes = await new Promise<ArrayBuffer>((done) => { const r = new FileReader(); r.onload = () => done(r.result as ArrayBuffer); r.readAsArrayBuffer(b); });
      return Math.max(...new Int16Array(bytes.slice(44))) / 0x7fff;
    };
    const t = new PartyTakes([], () => {});
    t.setLines([{ id: "1", startMs: 0, endMs: 1000 }], async () => speech(tone(0.4)));
    await t.save("", "1", 0, tone(0.05));
    expect(await t.audioUrl("", "1")).toBe("blob:1");
    expect(await t.audioUrl("", "1")).toBe("blob:1");
    expect(await loudest(blobs[0])).toBeCloseTo(0.4, 1);
    await t.normalize("", "1", false);
    expect(await t.audioUrl("", "1")).toBe("blob:2");
    expect(await loudest(blobs[1])).toBeCloseTo(0.05, 2);
  });

  it("follows the host's rules: silence stays, at most 20 dB, never clipping", () => {
    expect(speech(tone(0))).toBeNull();
    expect(matched(tone(0), 0.3).samples.every((s) => s === 0)).toBe(true);
    expect(Math.max(...matched(tone(0.002), 0.3).samples)).toBeCloseTo(0.02, 3);
    const pop = tone(0.1);
    pop.samples[100] = 0.8;
    expect(Math.max(...matched(pop, 0.5).samples)).toBeCloseTo(0.97, 3);
  });
});

describe("Hear myself", () => {
  it("goes on with the microphone you change to", async () => {
    const b = browser("KXR-428");
    render(<App platform={b.platform} />);
    const live = await screen.findByRole("switch", { name: "Hear myself" });
    fireEvent.click(live);
    await choose(screen.getByLabelText("Microphone"), "built-in");
    await waitFor(() => expect(b.mic.opened.at(-1)).toBe("built-in"));
    expect(live.getAttribute("aria-checked")).toBe("true");
    expect(b.mic.monitoring).toBe(true);
  });

  describe("in the browser's microphone", () => {
    const setup = () => {
      const heard: string[] = [];
      const stopped: string[] = [];
      const waiting: Record<string, () => void> = {};
      class FakeAudio {
        state = "running";
        destination = "speakers";
        resume() { return Promise.resolve(); }
        close() { return Promise.resolve(); }
        createAnalyser() { return { fftSize: 4, getFloatTimeDomainData() {} }; }
        createMediaStreamSource(s: { id: string }) { return { connect(to: unknown) { if (to === "speakers") heard.push(s.id); }, disconnect() {} }; }
      }
      vi.stubGlobal("AudioContext", FakeAudio);
      const slow = new Set<string>();
      Object.defineProperty(navigator, "mediaDevices", {
        configurable: true,
        value: {
          getUserMedia: ({ audio }: { audio: { deviceId?: { exact: string } } }) => new Promise((done) => {
            const id = audio.deviceId?.exact ?? "default";
            const give = () => done({ id, getTracks: () => [{ stop() { stopped.push(id); } }] });
            if (slow.has(id)) waiting[id] = give; else give();
          }),
          enumerateDevices: async () => [],
        },
      });
      return { heard, stopped, waiting, slow };
    };

    it("stays on when another one is opened, and is off after close", async () => {
      const { heard } = setup();
      const m = browserMic();
      await m.open("one", () => {});
      m.monitor(true);
      await m.open("two", () => {});
      expect(heard).toEqual(["one", "two"]);
      m.close();
      await m.open("three", () => {});
      expect(heard).toEqual(["one", "two"]);
    });

    it("a microphone that answers after another was picked, or after close, is turned off", async () => {
      const { stopped, waiting, slow } = setup();
      const m = browserMic();
      slow.add("one");
      const one = m.open("one", () => {});
      await m.open("two", () => {});
      waiting.one();
      await one;
      expect(stopped).toEqual(["one"]);
      slow.add("three");
      const three = m.open("three", () => {});
      m.close();
      waiting.three();
      await three;
      expect(stopped).toEqual(["one", "two", "three"]);
    });
  });
});

describe("Test mic: Record again", () => {
  it("says so, with the microphone, not a round arrow beside Play back", async () => {
    render(<App platform={browser("KXR-428").platform} />);
    fireEvent.click(await screen.findByRole("button", { name: "Test mic" }));
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    const again = await screen.findByRole("button", { name: "Record again" });
    expect(again.textContent).toBe("Record again");
    expect(again.querySelector("svg")?.getAttribute("data-icon")).toBe("mic");
  });
});
